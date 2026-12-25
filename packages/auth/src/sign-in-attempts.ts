/**
 * Brute-force protection for password sign-in.
 *
 * Attempts are counted in the shared AuditLog table, not in memory: every app
 * mounts the Auth.js handlers, so a per-process counter could be sidestepped
 * by trying another app. The rows double as a record of who tried to get in.
 *
 * An attempt is recorded before the password is checked, so parallel guesses
 * see each other, and removed again when it succeeds or was refused.
 */
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@asafarim/db";
import { getClientIpFromHeaders } from "./device-context";

export const SIGN_IN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILURES_PER_ACCOUNT = 10;
export const MAX_FAILURES_PER_IP = 30;

const ACTION = "sign_in_failed";

async function clientIp(): Promise<string | null> {
  try {
    return getClientIpFromHeaders(await headers());
  } catch {
    return null; // outside a request
  }
}

/**
 * `userId` when the identifier matched an account, so its email and username
 * share one counter. Unknown identifiers are stored as a hash: people
 * sometimes type a password into that field.
 */
export async function beginSignInAttempt(input: {
  userId: string | null;
  identifier: string;
}): Promise<{ allowed: boolean; clear: () => Promise<void> }> {
  const accountKey =
    input.userId ??
    `unknown:${createHash("sha256").update(input.identifier.toLowerCase()).digest("hex").slice(0, 32)}`;
  const ipAddress = await clientIp();

  const { id } = await prisma.auditLog.create({
    data: { action: ACTION, entity: "auth", entityId: accountKey, ipAddress },
    select: { id: true },
  });
  const clear = async () => {
    await prisma.auditLog.deleteMany({ where: { id } });
  };

  const recent = {
    action: ACTION,
    createdAt: { gte: new Date(Date.now() - SIGN_IN_WINDOW_MS) },
  };
  // Both counts include the row just written.
  const [forAccount, forIp] = await Promise.all([
    prisma.auditLog.count({ where: { ...recent, entityId: accountKey } }),
    ipAddress ? prisma.auditLog.count({ where: { ...recent, ipAddress } }) : 0,
  ]);
  const allowed = forAccount <= MAX_FAILURES_PER_ACCOUNT && forIp <= MAX_FAILURES_PER_IP;
  // Refused attempts leave no row, so retrying neither extends the wait nor
  // fills the table.
  if (!allowed) await clear();
  return { allowed, clear };
}
