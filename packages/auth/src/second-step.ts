/**
 * The second sign-in step for admins: a code from an authenticator app, or a
 * single-use recovery code. What it protects is in second-step-rules.ts.
 *
 * It switches on only after a first correct code, so a setup that went wrong
 * can't lock anyone out. If the app and the recovery codes are both gone:
 * infra/scripts/reset-second-step.sh on the server.
 */
import { createHash, randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret, prisma } from "@asafarim/db";
import { createTransport } from "./mailer";
import { ROLES } from "./roles";
import { renewCurrentSession } from "./session-version";
import { currentPeriod, matchTotp, toBase32, totpUri } from "./totp";

const RECOVERY_CODES = 10;
const ATTEMPT = "second_step_attempt";
const ATTEMPT_LIMITS = [
  { max: 10, windowMs: 15 * 60 * 1000 },
  { max: 50, windowMs: 24 * 60 * 60 * 1000 },
];

type Transaction = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type Failure = { ok: false; status: 400 | 403 | 409 | 429; error: string };
export type SecondStepResult<T = object> = ({ ok: true } & T) | Failure;

const WRONG_CODE: Failure = {
  ok: false,
  status: 400,
  error: "That code isn't right, or was already used. Wait for the next one and try again.",
};
const TOO_MANY: Failure = { ok: false, status: 429, error: "Too many wrong codes. Try again later." };
const NOT_ON: Failure = { ok: false, status: 409, error: "The second sign-in step isn't on." };

/** Recorded before the code is checked, so guesses sent at the same moment see each other. */
async function beginAttempt(userId: string): Promise<{ allowed: boolean; clear: () => Promise<void> }> {
  const { id } = await prisma.auditLog.create({
    data: { userId, action: ATTEMPT, entity: "auth", entityId: userId },
    select: { id: true },
  });
  const clear = async () => {
    await prisma.auditLog.deleteMany({ where: { id } });
  };
  const counts = await Promise.all(
    ATTEMPT_LIMITS.map(({ windowMs }) =>
      prisma.auditLog.count({
        where: { action: ATTEMPT, entityId: userId, createdAt: { gte: new Date(Date.now() - windowMs) } },
      })
    )
  );
  const allowed = counts.every((count, i) => count <= ATTEMPT_LIMITS[i]!.max);
  if (!allowed) await clear();
  return { allowed, clear };
}

async function record(userId: string, action: string): Promise<void> {
  await prisma.auditLog.create({ data: { userId, action, entity: "auth", entityId: userId } });
}

/** Best effort: tells the owner, in case it wasn't them. */
async function tellOwner(userId: string, subject: string, what: string): Promise<void> {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) return;
    const { transporter, from } = await createTransport({ timeoutMs: 10_000 });
    await transporter.sendMail({
      from,
      to: user.email,
      subject,
      text: `${what}\n\nIf this wasn't you, change your password, sign out your other devices in your account settings and tell us through the contact form on asafarim.com.`,
    });
  } catch (error) {
    console.error("[auth] second step notice failed:", error instanceof Error ? error.message : error);
  }
}

/** 16 base32 characters (80 bits), so a plain hash is enough to store them. */
function createRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODES }, () =>
    toBase32(randomBytes(10)).match(/.{4}/g)!.join("-")
  );
}

function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(code.toUpperCase().replace(/[^A-Z2-7]/g, "")).digest("hex");
}

async function replaceRecoveryCodes(tx: Transaction, userId: string, codes: string[]): Promise<void> {
  await tx.userRecoveryCode.deleteMany({ where: { userId } });
  await tx.userRecoveryCode.createMany({
    data: codes.map((code) => ({ userId, codeHash: hashRecoveryCode(code) })),
  });
}

function openSecret(sealed: string): Buffer {
  return Buffer.from(decryptSecret(sealed), "base64");
}

/** Begins setup, or begins it again. Nothing is asked for until `confirmSecondStep`. */
export async function startSecondStep(userId: string): Promise<SecondStepResult<{ secret: string; uri: string }>> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      secondStep: { select: { confirmedAt: true } },
      userRoles: { select: { role: { select: { name: true } } } },
    },
  });
  const isAdmin = user?.userRoles.some(
    ({ role }: { role: { name: string } }) => role.name === ROLES.SUPERADMIN || role.name === ROLES.ADMIN
  );
  if (!user || !isAdmin) {
    return { ok: false, status: 403, error: "Only admin accounts use a second sign-in step." };
  }
  if (user.secondStep?.confirmedAt) {
    return { ok: false, status: 409, error: "The second sign-in step is already on." };
  }

  const secret = randomBytes(20);
  const sealed = encryptSecret(secret.toString("base64"));
  if (user.secondStep) {
    // Only while unconfirmed, also when another tab confirms at this moment.
    const replaced = await prisma.userSecondStep.updateMany({
      where: { userId, confirmedAt: null },
      data: { secret: sealed, lastPeriod: 0 },
    });
    if (replaced.count === 0) {
      return { ok: false, status: 409, error: "The second sign-in step is already on." };
    }
  } else {
    await prisma.userSecondStep.create({ data: { userId, secret: sealed } });
  }
  return { ok: true, secret: toBase32(secret), uri: totpUri(secret, user.email) };
}

/**
 * Switches the second step on after a first correct code. Signs out every
 * other device, and returns the recovery codes: the only time they are shown.
 */
export async function confirmSecondStep(
  userId: string,
  code: string
): Promise<SecondStepResult<{ recoveryCodes: string[] }>> {
  const setup = await prisma.userSecondStep.findUnique({ where: { userId } });
  if (!setup || setup.confirmedAt) {
    return { ok: false, status: 409, error: "Start the setup again." };
  }
  const attempt = await beginAttempt(userId);
  if (!attempt.allowed) return TOO_MANY;
  const period = matchTotp(openSecret(setup.secret), code.replace(/\s/g, ""));
  if (period === null) return WRONG_CODE;

  const recoveryCodes = createRecoveryCodes();
  // All or nothing, and only one of two confirmations sent at once gets through:
  // the codes shown are always the ones that work.
  const sessionVersion = await prisma.$transaction(async (tx) => {
    const confirmed = await tx.userSecondStep.updateMany({
      where: { userId, confirmedAt: null, secret: setup.secret },
      data: { confirmedAt: new Date(), lastPeriod: period },
    });
    if (confirmed.count === 0) return null;
    await replaceRecoveryCodes(tx, userId, recoveryCodes);
    const user = await tx.user.update({
      where: { id: userId },
      data: { sessionVersion: { increment: 1 } },
      select: { sessionVersion: true },
    });
    return user.sessionVersion;
  });
  if (sessionVersion === null) {
    return { ok: false, status: 409, error: "Start the setup again." };
  }
  // If this fails, the person signs in again once they have saved the codes.
  await renewCurrentSession(userId, { sessionVersion, secondStepAt: Math.floor(Date.now() / 1000) });
  await attempt.clear();
  await record(userId, "second_step_on");
  await tellOwner(
    userId,
    "Your second sign-in step is on",
    "Admin access to your ASafariM account now needs a code from your authenticator app. All other devices were signed out."
  );
  return { ok: true, recoveryCodes };
}

/**
 * Checks a code and uses it up. Returns the sealed secret it was checked
 * against, so that what follows can't touch a setup made in the meantime.
 */
async function useCode(userId: string, input: string): Promise<SecondStepResult<{ secret: string }>> {
  const step = await prisma.userSecondStep.findUnique({ where: { userId } });
  if (!step?.confirmedAt) return NOT_ON;
  const attempt = await beginAttempt(userId);
  if (!attempt.allowed) return TOO_MANY;

  const digits = input.replace(/\s/g, "");
  if (/^\d{6}$/.test(digits)) {
    const period = matchTotp(openSecret(step.secret), digits, currentPeriod());
    if (period === null) return WRONG_CODE;
    const used = await prisma.userSecondStep.updateMany({
      where: { userId, secret: step.secret, lastPeriod: { lt: period } },
      data: { lastPeriod: period },
    });
    if (used.count === 0) return WRONG_CODE;
  } else {
    const used = await prisma.userRecoveryCode.updateMany({
      where: { userId, codeHash: hashRecoveryCode(input), usedAt: null },
      data: { usedAt: new Date() },
    });
    if (used.count === 0) return WRONG_CODE;
    const left = await prisma.userRecoveryCode.count({ where: { userId, usedAt: null } });
    await record(userId, "second_step_recovery_code_used");
    await tellOwner(
      userId,
      "A recovery code was used",
      `A recovery code was just used on your ASafariM account. You have ${left} left. You can make new ones in your account settings.`
    );
  }
  await attempt.clear();
  return { ok: true, secret: step.secret };
}

/** Gives the current session its admin roles, for as long as second-step-rules.ts says. */
export async function passSecondStep(userId: string, code: string): Promise<SecondStepResult> {
  const used = await useCode(userId, code);
  if (!used.ok) return used;
  const userRoles = await prisma.userRole.findMany({
    where: { userId },
    select: { role: { select: { name: true } } },
  });
  const renewed = await renewCurrentSession(userId, {
    secondStepAt: Math.floor(Date.now() / 1000),
    // Proxies read the cookie as it is, before the next re-check.
    roles: userRoles.map(({ role }: { role: { name: string } }) => role.name),
    secondStepPending: false,
  });
  if (!renewed) {
    return { ok: false, status: 409, error: "Your session has ended. Sign in and try again." };
  }
  await record(userId, "second_step_passed");
  return { ok: true };
}

/** Makes ten new recovery codes; the old ones stop working. */
export async function renewRecoveryCodes(
  userId: string,
  code: string
): Promise<SecondStepResult<{ recoveryCodes: string[] }>> {
  const used = await useCode(userId, code);
  if (!used.ok) return used;
  const recoveryCodes = createRecoveryCodes();
  const renewed = await prisma.$transaction(async (tx) => {
    // Changes nothing, but holds the row, so the setup can't be replaced until the codes are in.
    const { secret } = used;
    const held = await tx.userSecondStep.updateMany({ where: { userId, secret }, data: { secret } });
    if (held.count === 0) return false;
    await replaceRecoveryCodes(tx, userId, recoveryCodes);
    return true;
  });
  if (!renewed) return NOT_ON;
  await record(userId, "second_step_recovery_codes_renewed");
  return { ok: true, recoveryCodes };
}

export async function removeSecondStep(userId: string, code: string): Promise<SecondStepResult> {
  const used = await useCode(userId, code);
  if (!used.ok) return used;
  const removed = await prisma.$transaction(async (tx) => {
    const step = await tx.userSecondStep.deleteMany({ where: { userId, secret: used.secret } });
    if (step.count === 0) return false;
    await tx.userRecoveryCode.deleteMany({ where: { userId } });
    return true;
  });
  if (!removed) return NOT_ON;
  await record(userId, "second_step_off");
  await tellOwner(
    userId,
    "Your second sign-in step was turned off",
    "Admin access to your ASafariM account no longer needs a code from your authenticator app."
  );
  return { ok: true };
}
