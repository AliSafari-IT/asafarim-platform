/**
 * Where a Testora mail goes. Testora keeps no copy of anyone's address: in
 * app-auth mode (testora.cloud, qa.testora.cloud) the address is read, at
 * send time, from @asafarim/app-auth's own account row, and only for an
 * enabled account. Identities from other issuers (the OIDC ones) and
 * platform mode (local development) have no address here, so they get no
 * mail.
 */
export interface Queryable {
  query<R extends Record<string, unknown> = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: R[] }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The address of an app-auth account, or null (unknown, disabled, or not an app-auth id). */
export async function appAuthAddress(db: Queryable, userId: string | null | undefined): Promise<string | null> {
  if (!userId || !UUID.test(userId)) return null;
  const { rows } = await db.query<{ email: string }>(
    "SELECT email FROM app_auth_users WHERE id = $1::uuid AND disabled_at IS NULL",
    [userId],
  );
  return rows[0]?.email ?? null;
}

/** The address of a grant-store identity: only Testora's own accounts (iss = Testora's origin) have one. */
export async function identityAddress(
  db: Queryable,
  key: { iss: string; sub: string },
  appAuthOrigin: string | null,
): Promise<string | null> {
  if (!appAuthOrigin || key.iss !== appAuthOrigin) return null;
  return appAuthAddress(db, key.sub);
}

/**
 * Claims the welcome mail of an app-auth account: true for exactly one caller, and only while the account is
 * enabled and younger than `windowHours` (so accounts from before the welcome mail existed never get one).
 */
export async function claimWelcome(db: Queryable, userId: string, windowHours: number): Promise<boolean> {
  if (!UUID.test(userId)) return false;
  const { rows } = await db.query<{ recipient: string }>(
    `INSERT INTO system_email_sends (kind, recipient)
       SELECT 'welcome', u.id::text FROM app_auth_users u
        WHERE u.id = $1::uuid AND u.disabled_at IS NULL
          AND u.created_at > now() - make_interval(hours => $2)
     ON CONFLICT DO NOTHING RETURNING recipient`,
    [userId, windowHours],
  );
  return rows.length > 0;
}

/** Counts from a finished run's reports (`{ status }` items); anything else counts as nothing. */
export function summarizeReports(result: unknown): { passed: number; failed: number; total: number } {
  const items = Array.isArray(result) ? (result as { status?: unknown }[]) : [];
  const passed = items.filter((r) => r?.status === "passed").length;
  const failed = items.filter((r) => r?.status === "failed" || r?.status === "error").length;
  return { passed, failed, total: items.length };
}
