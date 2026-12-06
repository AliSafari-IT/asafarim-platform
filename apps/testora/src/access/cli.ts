/**
 * Owner-run access CLI (P3b § 5). Runs on the server, in the migrator image, against Testora's own database:
 *
 *   cd /var/repos/asafarim-com && export IMAGE_TAG="$(git rev-parse HEAD)"
 *   T="docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --no-deps testora-migrate"
 *   $T pnpm --filter testora access:bootstrap
 *   $T pnpm --filter testora access:list
 *   $T pnpm --filter testora access:revoke <grant-id>
 *
 * Keep --env-file and --no-deps: without them `run` recreates testora-postgres before it fails (#1001).
 *
 * - bootstrap: refuses while an active admin/superadmin grant exists; otherwise prints ONE code (15 min, single use) to
 *   this terminal only. Redeem it at /settings/access/bootstrap while signed in: the grant goes to that session.
 * - list:      grant ids, roles, how granted, label, dates. No subject, issuer or e-mail address.
 * - revoke:    break-glass; revokes any grant by id (the last superadmin included), audited as `break_glass`.
 * - retire-issuer <issuer>: after a sign-in switch, revokes every active grant of the old issuer (audited as
 *   `issuer_retired`), e.g. https://id.asafarim.site once testora.cloud uses its own accounts. Then bootstrap again.
 *
 * The code is written to stdout only, never to a log or the database (only its hash is stored).
 */
import { Pool } from "pg";
import { breakGlassRevoke, issueBootstrapCode, listGrants, retireIssuer } from "../lib/access/store";
import { resolveAuthMode } from "../lib/auth/mode";
import { isUuid } from "../lib/access/ids";

const connectionString =
  process.env.TESTORA_DATABASE_URL ?? "postgres://e2e_testora:e2e_testora@127.0.0.1:55434/e2e-testing-db";

export async function run(argv: string[], pool: Pool, out: (s: string) => void): Promise<number> {
  const [command, arg] = argv;
  switch (command) {
    case "bootstrap": {
      const r = await issueBootstrapCode(pool);
      if (!r.ok) {
        out(`Refused: ${r.reason === "admin_exists" ? "Testora already has an active admin or superadmin." : r.reason}`);
        return 1;
      }
      out("Bootstrap code (valid 15 minutes, single use; any earlier code no longer works):");
      out("");
      out(`  ${r.code}`);
      out("");
      out("Sign in to Testora as yourself, open /settings/access/bootstrap and enter it. Do not share it.");
      return 0;
    }
    case "list": {
      const grants = await listGrants(pool, null);
      if (!grants.length) out("No grants.");
      for (const g of grants) {
        const state = g.revokedAt ? `revoked ${g.revokedAt.toISOString()} (${g.revokeReason ?? "-"})` : "active";
        out(`${g.id}  ${g.role.padEnd(10)}  ${g.via.padEnd(9)}  ${g.createdAt.toISOString()}  ${state}  ${g.label ?? ""}`);
      }
      return 0;
    }
    case "revoke": {
      if (!isUuid(arg)) {
        out("Usage: access:revoke <grant-id>   (see access:list)");
        return 2;
      }
      const r = await breakGlassRevoke(pool, arg);
      out(r.ok ? "Revoked. Takes effect within 60 s." : `Refused: ${r.reason}`);
      return r.ok ? 0 : 1;
    }
    case "retire-issuer": {
      let parsed: URL | null = null;
      try {
        parsed = arg && !/\s/.test(arg) ? new URL(arg) : null;
      } catch {
        parsed = null;
      }
      if (!arg || !parsed || (parsed.protocol !== "https:" && parsed.protocol !== "http:")) {
        out("Usage: access:retire-issuer <issuer>   (e.g. https://id.asafarim.site)");
        return 2;
      }
      let current: string;
      try {
        const mode = resolveAuthMode(process.env);
        if (mode.kind === "app-auth") current = mode.origin;
        else if (mode.kind === "oidc") current = mode.issuer;
        else throw new Error("no issuer in platform mode");
      } catch {
        // Without the current issuer the "never retire the issuer people sign in with" check can't hold.
        out("Refused: can't tell which issuer Testora signs in with now (check TESTORA_AUTH_MODE / TESTORA_ORIGIN).");
        return 1;
      }
      const r = await retireIssuer(pool, arg, current);
      if (!r.ok) {
        out(r.reason === "current_issuer" ? "Refused: Testora signs in with that issuer now." : `Refused: ${r.reason}`);
        return 1;
      }
      out(`Revoked ${r.revoked} active grant(s) of that issuer. If no admin remains, run access:bootstrap.`);
      return 0;
    }
    default:
      out("Usage: access:bootstrap | access:list | access:revoke <grant-id> | access:retire-issuer <issuer>");
      return 2;
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const pool = new Pool({ connectionString });
  run(process.argv.slice(2), pool, (s) => console.log(s))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      console.error(err instanceof Error ? `Failed: ${err.message}` : "Failed");
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
