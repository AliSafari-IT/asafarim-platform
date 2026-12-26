import "server-only";
import { after } from "next/server";
import { authMode } from "./accounts";
import { getAppSession, type AppSession } from "./accounts/session";
import { getJobmatchDb } from "./db/client";
import type { Prisma } from "./db/generated";
import { logError } from "./observability/logger";

/**
 * Workspace resolution — the app's single authorization boundary in M1.
 *
 * Every ResuMatch row that will ever describe a candidate hangs off a
 * Workspace, and a Workspace is reachable only through the opaque user id on
 * the current session: the platform's, or a ResuMatch account's
 * (lib/accounts). No route takes a workspace id from the
 * client, which is what makes IDOR structurally unavailable here rather
 * than something each future handler has to remember to check.
 */

export interface WorkspaceRef {
  id: string;
  createdAt: Date;
}

/** Whose workspace it is, by the id of the sign-in that is in use. */
export type WorkspaceOwner = { platformUserId: string } | { accountId: string };

const ownerOf = (session: AppSession): WorkspaceOwner =>
  authMode().kind === "platform" ? { platformUserId: session.user.id } : { accountId: session.user.id };

/**
 * The signed-in user's workspace, created on first visit. `onCreated` runs
 * once, only for the request that actually created it (never for the loser
 * of the first-visit race below), after the row and its audit event exist.
 */
export async function getOrCreateWorkspace(
  owner: WorkspaceOwner,
  options: { onCreated?: (workspace: WorkspaceRef) => Promise<void> } = {},
): Promise<WorkspaceRef> {
  const db = getJobmatchDb();
  const existing = await db.workspace.findUnique({
    where: owner,
    select: { id: true, createdAt: true },
  });
  if (existing) return existing;

  try {
    const created = await db.workspace.create({
      data: owner,
      select: { id: true, createdAt: true },
    });
    await recordAuditEvent(created.id, "workspace.created");
    // Never lets a side effect (the welcome mail) fail the first visit.
    await options.onCreated?.(created).catch((error: unknown) => logError("workspace.on_created.failed", error));
    return created;
  } catch (error) {
    // Two requests can race here on a user's very first visit — a page
    // render and a prefetch of the same route both miss the read above.
    // The unique index on the owner is what makes that safe: the
    // loser re-reads rather than surfacing a 500, and only the winner
    // writes the workspace.created audit event.
    if (!isUniqueConstraintViolation(error)) throw error;

    const raced = await db.workspace.findUnique({
      where: owner,
      select: { id: true, createdAt: true },
    });
    if (raced) return raced;
    throw error;
  }
}

/**
 * The current viewer's workspace, or null when nobody is signed in, the
 * platform account has been deactivated, or the ResuMatch account is not
 * approved. Deactivation is checked here and
 * not only in the proxy: a JWT stays valid until it expires, so an account
 * disabled mid-session must lose access at the data boundary too.
 */
export async function getCurrentWorkspace(): Promise<WorkspaceRef | null> {
  const session = await getAppSession();
  if (!session?.approved) return null;

  try {
    return await getOrCreateWorkspace(ownerOf(session), {
      onCreated: () => scheduleWelcomeEmail(session.user.email, session.user.name),
    });
  } catch (error) {
    // A database outage must not render as "you are signed out" — the page
    // shows an error state instead, and the cause lands in the logs.
    logError("workspace.resolve.failed", error);
    throw error;
  }
}

/**
 * For taking out or deleting one's data: the workspace of a signed-in person
 * whether or not they may still use ResuMatch. Never creates one.
 */
export async function findOwnWorkspace(): Promise<WorkspaceRef | null> {
  if (authMode().kind === "platform") return getCurrentWorkspace();
  const session = await getAppSession();
  if (!session) return null;
  return getJobmatchDb().workspace.findUnique({ where: ownerOf(session), select: { id: true, createdAt: true } });
}

/**
 * The welcome mail (lib/systemEmail), after the response: the first page a
 * person sees never waits on SMTP, and a mail that fails is only logged.
 * Staff can switch it off or reword it in /admin/emails.
 */
async function scheduleWelcomeEmail(email: string | null, name: string | null): Promise<void> {
  if (!email) return;
  // The language is read now: cookies() is not available inside after()
  // when it was scheduled from a Server Component.
  const { getTranslator } = await import("./i18n-server");
  const { locale } = await getTranslator().catch(() => ({ locale: null }));
  after(async () => {
    const { sendWelcomeEmail } = await import("./systemEmail/service");
    await sendWelcomeEmail(email, { name, locale });
  });
}

/**
 * Name and email from the session, for prefilling a brand-new
 * profile only. Never used to overwrite a profile the candidate has already
 * saved — Hub's account name is a starting point, not a source of truth for
 * a document ResuMatch never touches after the first draft.
 */
export async function getSessionAccountInfo(): Promise<{ fullName: string | null; email: string | null }> {
  const session = await getAppSession();
  return {
    fullName: session?.user.name ?? null,
    email: session?.user.email ?? null,
  };
}

/** Append-only audit write. Metadata is redacted by the audit helper. */
export async function recordAuditEvent(
  workspaceId: string | null,
  action: string,
  metadata?: Record<string, unknown>,
): Promise<void> {
  const { redact } = await import("./observability/redact");
  try {
    await getJobmatchDb().auditEvent.create({
      data: {
        workspaceId,
        action,
        metadata: metadata ? (redact(metadata) as Prisma.InputJsonValue) : undefined,
      },
    });
  } catch (error) {
    // Audit writes must never fail a user action in M1; the miss is logged
    // so it is visible. Hard-failing on audit becomes a decision of its own
    // when data-rights workflows land in JM-023.
    logError("audit.write.failed", error, { action });
  }
}

/**
 * Prisma's unique-constraint error, identified by code rather than by
 * message text so a driver upgrade cannot silently turn a handled race
 * into a 500.
 */
function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}
