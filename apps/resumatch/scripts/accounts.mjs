/**
 * ResuMatch's own accounts, from the command line. The only way to make an
 * administrator. In production: infra/scripts/resumatch-accounts.sh.
 *
 *   node scripts/accounts.mjs list
 *   node scripts/accounts.mjs grant EMAIL            makes an administrator (and approves the account)
 *   node scripts/accounts.mjs revoke EMAIL           no longer an administrator
 *   node scripts/accounts.mjs status EMAIL approved  or rejected, suspended, revoked
 *   node scripts/accounts.mjs move-ids               platform ids of people who still have to be moved
 *   node scripts/accounts.mjs move [--apply]         reads their addresses as JSON from standard input
 */
import { canChange } from "@asafarim/access-control/server";
import { postgresStores } from "@asafarim/access-control/postgres";
import { createGrants } from "@asafarim/app-auth/grants";
import { accountsPool } from "./lib/accounts-pool.mjs";
import { idsToMove, moveAccounts } from "./lib/move-accounts.mjs";

const USAGE =
  "Usage: accounts.mjs list | grant EMAIL | revoke EMAIL | status EMAIL approved|rejected|suspended|revoked | move-ids | move [--apply]";
const BY = "command line";

const [action, value, to] = process.argv.slice(2);
const pool = accountsPool();
const { activation } = postgresStores(pool);
const grants = createGrants({ db: pool, roles: ["admin"] });

async function accountId() {
  if (!value?.includes("@")) throw new Error(USAGE);
  const { rows } = await pool.query("SELECT id::text AS id FROM app_auth_users WHERE email = $1", [value.trim().toLowerCase()]);
  if (!rows[0]) throw new Error("There is no account with this address. Register in ResuMatch first.");
  return rows[0].id;
}

const statusOf = async (id) => (await activation.get(id))?.status ?? "none";

/** `now` is the status the decision was made on: if somebody changed it since, theirs stays. */
async function setStatus(id, next, now) {
  if (now === next) return "Nothing to change.";
  if (!canChange(now, next)) throw new Error(`This account is "${now}", so it cannot become "${next}".`);
  const changed = await activation.change({ userId: id, to: next, actorId: BY, reason: null, expected: now, now: new Date() });
  if (!changed.ok) throw new Error(`Somebody else just made this account "${changed.status}", so its status was not changed. Look again.`);
  return "Done.";
}

async function setAdmin(make) {
  const id = await accountId();
  const { changed } = await grants[make ? "grant" : "revoke"]({ email: value, role: "admin", by: BY });
  // An administrator uses ResuMatch too. A suspended account stays suspended until somebody says otherwise.
  const now = await statusOf(id);
  if (make && now === "suspended") {
    return `Done, but the account is suspended. Use: status ${value} approved`;
  }
  const approved = make ? await setStatus(id, "approved", now) : null;
  return changed || approved === "Done." ? "Done." : "Nothing to change.";
}

async function list() {
  const { rows } = await pool.query(
    `SELECT u.email, u.disabled_at IS NOT NULL AS disabled, coalesce(a.status, 'none') AS status,
            EXISTS (SELECT 1 FROM app_auth_grants g WHERE g.user_id = u.id AND g.role = 'admin') AS admin
       FROM app_auth_users u LEFT JOIN access_control_activations a ON a.user_id = u.id::text ORDER BY u.email`,
  );
  return rows.map((r) => `${r.email}: ${[r.status, r.admin && "admin", r.disabled && "disabled"].filter(Boolean).join(", ")}`).join("\n");
}

async function move() {
  if (value !== undefined && value !== "--apply") throw new Error(USAGE);
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  // psql prints nothing at all when nobody was asked for.
  const people = JSON.parse(text.trim() || "[]");
  if (!Array.isArray(people)) throw new Error("Expected a JSON list of people on standard input.");
  const apply = value === "--apply";
  const count = async () => (await pool.query("SELECT count(*)::int AS n FROM public.workspaces")).rows[0].n;
  const before = await count();
  const { moved, ...left } = await moveAccounts(pool, people, { apply });
  const reasons = {
    notOnPlatform: "no account or address on the platform",
    addressNotVerified: "address was never verified on the platform",
    addressTwice: "the same address belongs to two people",
    alreadyHasData: "already registered here, with data of their own",
  };
  return [
    `${apply ? "Moved" : "Would move"}: ${moved.length}`,
    ...Object.entries(left).flatMap(([key, ids]) =>
      ids.length ? [`Not moved, ${reasons[key]}: ${ids.length}`, ...ids.map((id) => `  ${id}`)] : [],
    ),
    `Workspaces before: ${before}, after: ${await count()}`,
    ...(apply ? [] : ["Nothing was changed. Add --apply to do it."]),
  ].join("\n");
}

async function main() {
  if (action === "list") return list();
  if (action === "move-ids") return (await idsToMove(pool)).join(",");
  if (action === "move") return move();
  if (action === "grant" || action === "revoke") return setAdmin(action === "grant");
  if (action === "status" && ["approved", "rejected", "suspended", "revoked"].includes(to)) {
    const id = await accountId();
    return setStatus(id, to, await statusOf(id));
  }
  throw new Error(USAGE);
}

try {
  console.log(await main());
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
