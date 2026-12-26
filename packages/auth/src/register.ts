import { z } from "zod";
import { prisma } from "@asafarim/db";
import { hashPassword } from "./providers";
import { slugifyUsername } from "./username";
import { ensureDefaultRole } from "./config";
import { TERMS_VERSION } from "./legal";
import { admitRequest } from "./request-limits";
import { CreateLocationInputSchema, createUserLocation } from "./locations";

export const RegisterInputSchema = z.object({
  name: z.string().trim().max(120).optional(),
  username: z.string().trim().min(3).max(24),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(200),
  location: CreateLocationInputSchema.optional(),
  acceptTerms: z.literal(true, { error: "Please agree to the Terms of Service to create an account." }),
});

export type RegisterInput = z.infer<typeof RegisterInputSchema>;

export type RegisterResult =
  | {
      ok: true;
      /**
       * Null when the address already has an account. Never tell the caller:
       * the owner finds out from the confirmation code sent to the address,
       * which signs them in to the account they have.
       */
      user: { id: string; email: string; name: string | null; username: string | null } | null;
    }
  | { ok: false; status: 400 | 409 | 429; error: string };

const HOUR_MS = 60 * 60 * 1000;
export const MAX_REGISTRATIONS_PER_VISITOR = 10;
export const MAX_REGISTRATIONS_PER_HOUR = 100;

/**
 * Self-registration: validates input, enforces email/username uniqueness,
 * hashes the password (never stored in plaintext), records which version of
 * the terms was accepted, assigns the default role,
 * and optionally creates a first UserLocation if address fields were given.
 * Mirrors the OAuth auto-provision path in config.ts (same username
 * generation, same default-role assignment) so both routes into the
 * platform produce equivalent accounts.
 */
export async function registerUser(rawInput: unknown): Promise<RegisterResult> {
  const parsed = RegisterInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, status: 400, error: parsed.error.issues.map((i) => i.message).join(", ") };
  }
  const input = parsed.data;

  const normalizedEmail = input.email.toLowerCase().trim();
  const normalizedUsername = slugifyUsername(input.username);
  if (normalizedUsername.length < 3) {
    return { ok: false, status: 400, error: "Username must be at least 3 characters." };
  }

  const admitted = await admitRequest({
    action: "register_requested",
    email: normalizedEmail,
    perVisitor: { max: MAX_REGISTRATIONS_PER_VISITOR, windowMs: HOUR_MS },
    overall: { max: MAX_REGISTRATIONS_PER_HOUR, windowMs: HOUR_MS },
  });
  if (!admitted) {
    return { ok: false, status: 429, error: "Too many sign-ups right now. Please try again in an hour." };
  }

  const [existingEmail, existingUsername] = await Promise.all([
    prisma.user.findUnique({ where: { email: normalizedEmail }, select: { id: true } }),
    prisma.user.findUnique({ where: { username: normalizedUsername }, select: { id: true } }),
  ]);

  if (existingUsername) {
    return { ok: false, status: 409, error: "This username is already taken." };
  }

  // Before the next check, so that both answers take as long.
  const hashedPassword = await hashPassword(input.password);
  if (existingEmail) return { ok: true, user: null };

  const user = await prisma.user.create({
    data: {
      name: input.name?.trim() || null,
      username: normalizedUsername,
      email: normalizedEmail,
      password: hashedPassword,
      // Same write as the user, so no account can exist without it. The
      // version comes from the server, never from the request.
      termsAcceptances: { create: { termsVersion: TERMS_VERSION, method: "password" } },
    },
    select: { id: true, email: true, name: true, username: true },
  });

  await ensureDefaultRole(user.id);

  // Only create a location if at least one actual address field was filled
  // in — `type`/`source`/`isPrimary` always carry zod defaults, so checking
  // those alone would create an empty row on every signup.
  const hasAddressContent = [
    input.location?.formatted,
    input.location?.street1,
    input.location?.city,
    input.location?.state,
    input.location?.postalCode,
    input.location?.country,
  ].some((v) => v !== undefined && v !== "");

  if (input.location && hasAddressContent) {
    try {
      await createUserLocation(user.id, { ...input.location, isPrimary: true });
    } catch (error) {
      // Don't fail registration if the address couldn't be saved — it can
      // always be added later from the profile page.
      console.error("[register] failed to create initial location:", error);
    }
  }

  return { ok: true, user };
}
