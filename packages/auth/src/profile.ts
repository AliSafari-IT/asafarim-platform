import { z } from "zod";
import { prisma } from "@asafarim/db";
import { hashPassword, verifyPassword } from "./providers";
import { createTransport } from "./mailer";
import { beginSignInAttempt } from "./sign-in-attempts";
import { slugifyUsername } from "./username";

export const UpdateProfileInputSchema = z.object({
  name: z.string().trim().max(120).nullable().optional(),
  username: z.string().trim().min(3).max(24).optional(),
  image: z.string().trim().max(1000).nullable().optional(),
  bio: z.string().trim().max(2000).nullable().optional(),
  jobTitle: z.string().trim().max(120).nullable().optional(),
  company: z.string().trim().max(120).nullable().optional(),
  website: z.string().trim().url().max(300).nullable().or(z.literal("")).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  preferredLocale: z.string().trim().max(20).nullable().optional(),
  timezone: z.string().trim().max(50).nullable().optional(),
});
export type UpdateProfileInput = z.infer<typeof UpdateProfileInputSchema>;

export type UpdateProfileResult =
  | { ok: true }
  | { ok: false; status: 400 | 409; error: string };

/** Updates the core profile fields for a user. Username changes are re-checked for uniqueness. */
export async function updateUserProfile(userId: string, rawInput: unknown): Promise<UpdateProfileResult> {
  const parsed = UpdateProfileInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, status: 400, error: parsed.error.issues.map((i) => i.message).join(", ") };
  }
  const input = parsed.data;

  const data: Record<string, unknown> = { ...input };

  if (input.username !== undefined) {
    const normalized = slugifyUsername(input.username);
    if (normalized.length < 3) {
      return { ok: false, status: 400, error: "Username must be at least 3 characters." };
    }
    const existing = await prisma.user.findFirst({
      where: { username: normalized, NOT: { id: userId } },
      select: { id: true },
    });
    if (existing) {
      return { ok: false, status: 409, error: "This username is already taken." };
    }
    data.username = normalized;
  }

  if (input.website === "") {
    data.website = null;
  }

  await prisma.user.update({ where: { id: userId }, data });
  return { ok: true };
}

export const ChangePasswordInputSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8).max(200),
});
export type ChangePasswordInput = z.infer<typeof ChangePasswordInputSchema>;

export type ChangePasswordResult =
  | { ok: true; sessionVersion: number }
  | { ok: false; status: 400 | 401 | 429; error: string };

/** Best effort: tells the owner, in case it wasn't them. */
async function sendPasswordChangedNotice(to: string): Promise<void> {
  try {
    const { transporter, from } = await createTransport({ timeoutMs: 10_000 });
    await transporter.sendMail({
      from,
      to,
      subject: "Your ASafariM password was changed",
      text: "The password of your ASafariM account was just changed, and all other devices were signed out.\n\nIf this wasn't you, sign in with an email code, sign out the other devices in your account settings, and tell us through the contact form on asafarim.com so we can remove the new password.",
    });
  } catch (error) {
    console.error("[auth] password change notice failed:", error instanceof Error ? error.message : error);
  }
}

/**
 * Changes (or sets, for OAuth-only accounts) a user's password. If the user
 * already has a password, `currentPassword` must be supplied and correct;
 * wrong guesses count towards the same limit as failed sign-ins.
 *
 * Every session ends, including the caller's: pass the returned
 * `sessionVersion` to `keepCurrentSession` to keep this device signed in.
 */
export async function changePassword(userId: string, rawInput: unknown): Promise<ChangePasswordResult> {
  const parsed = ChangePasswordInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, status: 400, error: parsed.error.issues.map((i) => i.message).join(", ") };
  }
  const input = parsed.data;

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, password: true } });
  if (!user) {
    return { ok: false, status: 401, error: "Not signed in." };
  }

  if (user.password) {
    if (!input.currentPassword) {
      return { ok: false, status: 400, error: "Current password is required." };
    }
    const attempt = await beginSignInAttempt({ userId, identifier: user.email });
    if (!attempt.allowed) {
      return { ok: false, status: 429, error: "Too many wrong passwords. Please try again in 15 minutes." };
    }
    const valid = await verifyPassword(input.currentPassword, user.password);
    if (!valid) {
      return { ok: false, status: 401, error: "Current password is incorrect." };
    }
    await attempt.clear();
  }

  const hashed = await hashPassword(input.newPassword);
  const { sessionVersion } = await prisma.user.update({
    where: { id: userId },
    data: { password: hashed, sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  });
  await sendPasswordChangedNotice(user.email);
  return { ok: true, sessionVersion };
}
