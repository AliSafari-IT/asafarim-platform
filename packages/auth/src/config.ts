import type { NextAuthConfig } from "next-auth";
import { headers } from "next/headers";
import { getBooleanSetting, prisma, Prisma } from "@asafarim/db";
import {
  googleProvider,
  credentialsProvider,
  emailCodeProvider,
} from "./providers";
import { AccountStatusUnavailableError, createAccountStatusClient, type AccountStatusLookup } from "./account-status";
import { TERMS_VERSION } from "./legal";
import { rolesAfterSecondStep } from "./second-step-rules";
import { generateUniqueUsername } from "./username";
import { parseUserAgent, getClientIpFromHeaders } from "./device-context";
import "./types";

type AuthUserLike = {
  id?: string;
  email?: string | null;
  name?: string | null;
  image?: string | null;
};

type AuthAccountLike = {
  provider: string;
  providerAccountId: string;
  type?: string;
  refresh_token?: string | null;
  access_token?: string | null;
  expires_at?: number | null;
  token_type?: string | null;
  scope?: string | null;
  id_token?: string | null;
  session_state?: string | null;
} | null;

function getCookieDomain(): string | undefined {
  const domain = process.env.AUTH_COOKIE_DOMAIN;
  if (domain) return domain;
  if (process.env.NODE_ENV === "production") return ".asafarim.com";
  // In development, use localhost to share cookies across ports
  return "localhost";
}

/** Assigns a user their first role (the system default) if they have none yet. */
export async function ensureDefaultRole(userId: string) {
  const existingRole = await prisma.userRole.findFirst({
    where: { userId },
    select: { id: true },
  });
  if (existingRole) return;

  const defaultRole = await prisma.role.findFirst({ where: { isDefault: true } });
  if (!defaultRole) return;

  await prisma.userRole.create({
    data: { userId, roleId: defaultRole.id },
  });
}

function getSuperadminEmails(): Set<string> {
  const raw = process.env.SUPERADMIN_EMAILS;
  if (!raw) return new Set();
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed
        .filter((entry): entry is string => typeof entry === "string")
        .map((entry) => entry.trim().toLowerCase())
    );
  } catch {
    console.warn("SUPERADMIN_EMAILS is not valid JSON; ignoring.");
    return new Set();
  }
}

/** Whether signing in with this (confirmed) address makes someone superadmin. */
export function isSuperadminEmail(email: string): boolean {
  return getSuperadminEmails().has(email.trim().toLowerCase());
}

/**
 * Grants the `superadmin` role to a user whose email is in the
 * `SUPERADMIN_EMAILS` allowlist, idempotently (upsert, never duplicated).
 *
 * `SEED_ADMIN_EMAIL` seeds the *first* admin at bootstrap time; this
 * allowlist is the ongoing mechanism — any listed email resolves to
 * superadmin on every sign-in, independent of the seed.
 */
export async function applySuperadminAllowlist(userId: string, email?: string | null) {
  if (!email) return;
  if (!isSuperadminEmail(email)) return;

  const superadmin = await prisma.role.findUnique({
    where: { name: "superadmin" },
    select: { id: true },
  });
  if (!superadmin) return;

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId, roleId: superadmin.id } },
    update: {},
    create: { userId, roleId: superadmin.id },
  });
}

/**
 * Best-effort request context for the current sign-in, read from
 * `next/headers` (works because this runs inside the NextAuth route
 * handler's own request scope). Returns nulls rather than throwing when
 * headers aren't available (e.g. called outside a request, or a future
 * caller outside Next's request context) — issue #349 requires existing
 * and unavailable records to show "not recorded", never a fabricated value.
 */
async function captureSignInContext(): Promise<{
  userAgentRaw: string | null;
  ipAddress: string | null;
}> {
  try {
    const headerList = await headers();
    return {
      userAgentRaw: headerList.get("user-agent"),
      ipAddress: getClientIpFromHeaders(headerList),
    };
  } catch {
    return { userAgentRaw: null, ipAddress: null };
  }
}

/**
 * Records a successful sign-in on the shared AuditLog table (action:
 * "sign_in") rather than a new model — Hub's User 360 adapter
 * (packages/activity/src/adapters/hub.ts) reads these back. This is the
 * one thing Hub's JWT session strategy genuinely cannot answer on its
 * own: Prisma's Session table is never populated (no DB session
 * adapter), so without this there is no record anywhere that a sign-in
 * ever happened. Never throws — a failed audit write must never block a
 * sign-in that's otherwise valid.
 *
 * Also captures normalized browser/OS context (issue #349) in `changes`,
 * and the client IP in the existing `ipAddress` column. Both are
 * best-effort: an unparseable or missing user-agent stores `device: null`
 * rather than inventing a value.
 */
export async function recordSignInEvent(
  userId: string,
  provider?: string,
  context?: { userAgentRaw?: string | null; ipAddress?: string | null }
) {
  try {
    const resolved = context ?? (await captureSignInContext());
    await prisma.auditLog.create({
      data: {
        userId,
        action: "sign_in",
        entity: "auth",
        changes: {
          provider: provider ?? "credentials",
          device: parseUserAgent(resolved.userAgentRaw),
          // Truncated: only useful for support/debugging, never displayed raw in the UI.
          userAgentRaw: resolved.userAgentRaw?.slice(0, 300) ?? null,
        } as unknown as Prisma.InputJsonValue,
        ipAddress: resolved.ipAddress,
      },
    });
  } catch (error) {
    console.error("[auth] failed to record sign-in event:", error);
  }
}

/** A sign-in would have created an account while the "registration.open" setting is off (#1034). */
class RegistrationClosedError extends Error {
  constructor() {
    super("New account registration is currently closed.");
    this.name = "RegistrationClosedError";
  }
}

const SIGN_IN_USER = {
  userRoles: { select: { role: { select: { name: true } } } },
  secondStep: { select: { confirmedAt: true } },
} as const;

async function ensureAuthUser(user: AuthUserLike, account?: AuthAccountLike) {
  const accountUser = account
    ? await prisma.account.findUnique({
        where: {
          provider_providerAccountId: {
            provider: account.provider,
            providerAccountId: account.providerAccountId,
          },
        },
        select: { userId: true },
      })
    : null;

  let dbUser = accountUser
    ? await prisma.user.findUnique({
        where: { id: accountUser.userId },
        include: SIGN_IN_USER,
      })
    : null;

  if (!dbUser && user.id) {
    dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: SIGN_IN_USER,
    });
  }

  if (!dbUser && user.email) {
    dbUser = await prisma.user.findUnique({
      where: { email: user.email },
      include: SIGN_IN_USER,
    });
  }

  if (!dbUser && user.email) {
    // Checked only here, after every lookup, so existing users are never
    // blocked. Same setting and fallback as Hub's /api/auth/register.
    if (!(await getBooleanSetting("registration.open", true))) {
      throw new RegistrationClosedError();
    }
    dbUser = await prisma.user.create({
      data: {
        email: user.email,
        name: user.name ?? null,
        image: user.image ?? null,
        emailVerified: new Date(),
        username: await generateUniqueUsername(
          user.name || user.email.split("@")[0] || "user"
        ),
        // New accounts only. The notice under Hub's Google button says that
        // continuing means agreeing to the terms (#1033).
        termsAcceptances: { create: { termsVersion: TERMS_VERSION, method: "google" } },
      },
      include: SIGN_IN_USER,
    });
  }

  if (!dbUser) return null;

  if (!dbUser.isActive) return dbUser;

  const updates: Record<string, unknown> = {};
  if (!dbUser.username) {
    updates.username = await generateUniqueUsername(
      dbUser.name || dbUser.email?.split("@")[0] || "user"
    );
  }
  // Google vouches for the address it reports, which is no longer the
  // account's own once an admin has changed that. A password proves nothing about it, and an
  // email code has already marked it verified (providers.ts).
  const googleVouches =
    account?.provider === "google" &&
    user.email?.trim().toLowerCase() === dbUser.email.toLowerCase();
  if (!dbUser.emailVerified && googleVouches) {
    updates.emailVerified = new Date();
    // Whoever signed up with this address never confirmed it, so their
    // password must not keep working on the real owner's account.
    if (dbUser.password) updates.password = null;
  }
  if (user.name && user.name !== dbUser.name) {
    updates.name = user.name;
  }
  if (user.image && user.image !== dbUser.image) {
    updates.image = user.image;
  }

  if (Object.keys(updates).length > 0) {
    dbUser = await prisma.user.update({
      where: { id: dbUser.id },
      data: updates,
      include: SIGN_IN_USER,
    });
  }

  if (account) {
    await prisma.account.upsert({
      where: {
        provider_providerAccountId: {
          provider: account.provider,
          providerAccountId: account.providerAccountId,
        },
      },
      update: {
        userId: dbUser.id,
        type: account.type ?? "oauth",
        refresh_token: account.refresh_token ?? undefined,
        access_token: account.access_token ?? undefined,
        expires_at: account.expires_at ?? undefined,
        token_type: account.token_type ?? undefined,
        scope: account.scope ?? undefined,
        id_token: account.id_token ?? undefined,
        session_state: account.session_state ?? undefined,
      },
      create: {
        userId: dbUser.id,
        provider: account.provider,
        providerAccountId: account.providerAccountId,
        type: account.type ?? "oauth",
        refresh_token: account.refresh_token ?? undefined,
        access_token: account.access_token ?? undefined,
        expires_at: account.expires_at ?? undefined,
        token_type: account.token_type ?? undefined,
        scope: account.scope ?? undefined,
        id_token: account.id_token ?? undefined,
        session_state: account.session_state ?? undefined,
      },
    });
  }

  await ensureDefaultRole(dbUser.id);
  if (dbUser.emailVerified) {
    await applySuperadminAllowlist(dbUser.id, dbUser.email);
  }
  await recordSignInEvent(dbUser.id, account?.provider);

  return prisma.user.findUnique({
    where: { id: dbUser.id },
    include: SIGN_IN_USER,
  });
}

/**
 * What an existing session is allowed to be right now, or null when the
 * account is gone or deactivated. Throws when the database can't answer.
 */
async function loadSessionUser(userId: string) {
  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      image: true,
      username: true,
      emailVerified: true,
      isActive: true,
      sessionVersion: true,
      userRoles: { select: { role: { select: { name: true } } } },
      secondStep: { select: { confirmedAt: true } },
    },
  });
  return dbUser?.isActive ? dbUser : null;
}

type SessionUser = NonNullable<Awaited<ReturnType<typeof loadSessionUser>>>;

/** Admin roles count in this session only once its second step is done, if the account has one. */
function applyRolesToToken(token: Record<string, unknown>, roles: string[], hasSecondStep: boolean) {
  const held = rolesAfterSecondStep(roles, hasSecondStep, token.secondStepAt);
  token.roles = held.roles;
  token.secondStepPending = held.pending;
}

/**
 * For a token kept without a re-check: a code still counts for no longer than
 * its 12 hours. Only accounts with a second step have a time in their token.
 */
function dropExpiredAdminRoles<T extends Record<string, unknown>>(token: T): T {
  if (typeof token.secondStepAt !== "number" || !Array.isArray(token.roles)) return token;
  const { roles, pending } = rolesAfterSecondStep(token.roles, true, token.secondStepAt);
  return pending ? { ...token, roles, secondStepPending: true } : token;
}

function applyDbUserToToken(token: Record<string, unknown>, dbUser: SessionUser | null) {
  if (!dbUser) return;
  token.sub = dbUser.id;
  applyRolesToToken(
    token,
    dbUser.userRoles.map((ur: { role: { name: string } }) => ur.role.name),
    Boolean(dbUser.secondStep?.confirmedAt)
  );
  token.name = dbUser.name;
  token.picture = dbUser.image;
  token.username = dbUser.username;
  token.emailVerified = dbUser.emailVerified?.toISOString() ?? null;
  token.isActive = dbUser.isActive;
}

/**
 * Whether the user was signed out everywhere after this session began.
 * Sessions from before versions existed count as 0. A token can be ahead of
 * a cached answer, so only a lower number ends the session.
 */
function isSignedOutElsewhere(token: Record<string, unknown>, current: number | undefined): boolean {
  const issued = typeof token.sessionVersion === "number" ? token.sessionVersion : 0;
  return issued < (current ?? 0);
}

let accountStatus: AccountStatusLookup | undefined;

/**
 * The same re-check as the database one, for apps without the platform
 * database: a removed role or a deactivated account takes effect within the
 * client's 60-second cache. As with a database outage, an unreachable Admin
 * must not sign everyone out, so the token is then kept. Admin-only gates
 * stay strict: `hasCurrentRole` refuses when it can't tell.
 */
async function recheckThroughAdmin<T extends Record<string, unknown>>(token: T, userId: string): Promise<T | null> {
  accountStatus ??= createAccountStatusClient({
    baseUrl: process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:3003",
    secret: process.env.INTERNAL_API_SECRET,
    timeoutMs: 2_000,
    backoffMs: 15_000,
  });
  try {
    const status = await accountStatus(userId);
    if (!status?.isActive || isSignedOutElsewhere(token, status.sessionVersion)) return null;
    const checked = { ...token, isActive: true };
    // Not told whether there is a second step: assume there is one.
    applyRolesToToken(checked, status.roles, status.hasSecondStep !== false);
    return checked;
  } catch (error) {
    if (error instanceof AccountStatusUnavailableError && error.backingOff) return dropExpiredAdminRoles(token);
    console.error(
      "[auth] could not re-check the session through Admin:",
      error instanceof AccountStatusUnavailableError ? error.message : error
    );
    return dropExpiredAdminRoles(token);
  }
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (secret) return secret;
  // `next build` collects page data with NODE_ENV=production but never
  // handles real requests, so a placeholder is safe there.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return "build-time-placeholder-secret-not-used-at-runtime";
  }
  if (process.env.NODE_ENV !== "production") {
    console.warn(
      "[auth] AUTH_SECRET not set, using dev-only fallback. Set AUTH_SECRET env var for production."
    );
    return "dev-secret-not-for-production-32-chars-min";
  }
  throw new Error("AUTH_SECRET environment variable is required in production");
}

/** Origins of the platform apps that may receive cross-origin auth callbacks. */
function getTrustedOrigins(): string[] {
  return [
    process.env.NEXT_PUBLIC_WEB_URL,
    process.env.NEXT_PUBLIC_HUB_URL,
    process.env.NEXT_PUBLIC_ADMIN_URL,
    process.env.NEXT_PUBLIC_SHOWCASE_URL,
    process.env.NEXT_PUBLIC_VIONTO_URL,
    process.env.NEXT_PUBLIC_TESTORA_URL,
    process.env.NEXT_PUBLIC_APPBUILDER_URL,
    process.env.NEXT_PUBLIC_EDUMATCH_URL,
    process.env.NEXT_PUBLIC_TIMELINEAI_URL,
    process.env.NEXT_PUBLIC_LABS_URL,
    process.env.NEXT_PUBLIC_RESUMATCH_URL,
    process.env.NEXT_PUBLIC_TASKSAI_URL,
    process.env.NEXT_PUBLIC_API_URL,
  ]
    .filter((u): u is string => Boolean(u))
    .map((u) => new URL(u).origin);
}

/**
 * Decides where Auth.js sends the browser after sign-in/out.
 *
 * - a relative URL is resolved against `baseUrl`;
 * - a URL on `baseUrl`'s origin is returned as is;
 * - a URL on a trusted platform origin is returned as is;
 * - anything else, including a value `new URL()` cannot parse, falls back to
 *   `baseUrl` (never throws, so a mangled link can't turn into a 500).
 */
export function resolveRedirect(
  url: string,
  baseUrl: string,
  trustedOrigins: () => readonly string[]
): string {
  if (url.startsWith("/")) return `${baseUrl}${url}`;
  try {
    const origin = new URL(url).origin;
    if (origin === baseUrl) return url;
    // Read lazily and inside the try, as before: a malformed NEXT_PUBLIC_*_URL
    // must not turn a redirect into a 500 either.
    if (trustedOrigins().includes(origin)) return url;
  } catch {
    // unparseable value: fall through to the safe default
  }
  return baseUrl;
}

/**
 * Providers whose sign-in is a fresh proof of a credential that Hub verifies itself: email + password
 * ("credentials") and the one-time email code ("email-code"). OAuth providers are deliberately absent.
 */
export const CREDENTIAL_PROOF_PROVIDERS: ReadonlySet<string> = new Set(["credentials", "email-code"]);

/**
 * On a sign-in, record when a Hub-verified credential was last proved, or clear the record when the sign-in
 * came through any other provider. Call it only from the sign-in branch of the jwt callback.
 */
export function stampCredentialProof(
  token: { credentialAuthTime?: number },
  account: { type?: string; provider?: string } | null | undefined,
  nowSec: number = Math.floor(Date.now() / 1000)
): void {
  if (account?.type === "credentials" && CREDENTIAL_PROOF_PROVIDERS.has(account.provider ?? "")) {
    token.credentialAuthTime = nowSec;
  } else {
    delete token.credentialAuthTime;
  }
}

export const authConfig: NextAuthConfig = {
  // JWT strategy: no database adapter needed; the jwt callback syncs the
  // token with the database via ensureAuthUser.
  // Getter so the secret is resolved on first request, not at import time
  // (next build imports this module without any env configured).
  get secret() {
    return getAuthSecret();
  },

  providers: [googleProvider, credentialsProvider, emailCodeProvider],

  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },

  cookies: {
    sessionToken: {
      name:
        process.env.NODE_ENV === "production"
          ? "__Secure-authjs.session-token"
          : "authjs.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        domain: getCookieDomain(),
      },
    },
    callbackUrl: {
      name:
        process.env.NODE_ENV === "production"
          ? "__Secure-authjs.callback-url"
          : "authjs.callback-url",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        domain: getCookieDomain(),
      },
    },
    csrfToken: {
      name:
        process.env.NODE_ENV === "production"
          ? "__Host-authjs.csrf-token"
          : "authjs.csrf-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },

  pages: {
    signIn: "/sign-in",
    error: "/sign-in",
  },

  callbacks: {
    async redirect({ url, baseUrl }) {
      return resolveRedirect(url, baseUrl, getTrustedOrigins);
    },

    async jwt({ token, user, account }) {
      if (user) {
        const dbUser = await ensureAuthUser(user, account);
        // Every sign-in asks for the second step again.
        delete token.secondStepAt;
        applyDbUserToToken(token, dbUser);
        // Set at sign-in only: a later read compares it, never renews it.
        token.sessionVersion = dbUser?.sessionVersion ?? 0;
        // When the person last proved a credential to Hub itself (password or email code), in seconds. An OAuth
        // callback is not such proof (the provider may answer from its own existing session), so it clears the
        // stamp. Refresh and update never set it. Hub's account-link consent (P3b) requires a recent stamp.
        stampCredentialProof(token, account);
        // Single hook point for "a sign-in just happened", regardless of
        // provider: this branch runs exactly once per successful sign-in
        // (not on token refresh). ensureAuthUser is also called from the
        // signIn callback below for OAuth providers (to decide isActive
        // before the token is even built), so the audit write lives here
        // only — writing it from both places would double-count every
        // OAuth sign-in in the login-history view (issue #349).
        if (dbUser) {
          await recordSignInEvent(dbUser.id, account?.provider);
        }
      }

      // Every later read of the session re-checks the account, so removing a
      // role or deactivating someone takes effect on their next request
      // instead of when the 30-day cookie expires. Returning null signs out.
      //
      // Apps on their own isolated database (ResuMatch, TasksAI) have no
      // DATABASE_URL by design and ask Admin's account-status API instead.
      // An app without INTERNAL_API_SECRET either (local development) keeps
      // the token as issued.
      if (!user && token.sub && !process.env.DATABASE_URL && process.env.INTERNAL_API_SECRET) {
        return recheckThroughAdmin(token, token.sub);
      }
      if (!user && token.sub && process.env.DATABASE_URL) {
        let dbUser: SessionUser | null;
        try {
          dbUser = await loadSessionUser(token.sub);
        } catch (error) {
          // A database outage must not sign everyone out.
          console.error("[auth] could not re-check the session:", error);
          return dropExpiredAdminRoles(token);
        }
        if (!dbUser || isSignedOutElsewhere(token, dbUser.sessionVersion)) return null;
        applyDbUserToToken(token, dbUser);
      }

      return dropExpiredAdminRoles(token);
    },

    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.sub!;
        session.user.roles = (token.roles as string[]) ?? [];
        session.user.username = (token.username as string | null) ?? null;
        session.user.emailVerified = (
          token.emailVerified ? new Date(token.emailVerified as string) : null
        ) as typeof session.user.emailVerified;
        session.user.isActive = token.isActive as boolean;
        if (token.secondStepPending) session.secondStepPending = true;
        if (typeof token.secondStepAt === "number") session.secondStepAt = token.secondStepAt;
        if (typeof token.name === "string" || token.name === null) {
          session.user.name = (token.name as string | null) ?? null;
        }
        if (typeof token.picture === "string" || token.picture === null) {
          session.user.image = (token.picture as string | null) ?? null;
        }
        if (typeof token.credentialAuthTime === "number") session.credentialAuthTime = token.credentialAuthTime;
      }
      return session;
    },

    async signIn({ user, account }) {
      // Credentials-type providers (email/password and email-code OTP) return
      // the user directly from authorize(); no need to call ensureAuthUser.
      // Non-credentials providers (Google OAuth, etc.) need account upsert.
      if (account?.type !== "credentials") {
        try {
          const dbUser = await ensureAuthUser(user, account);
          if (!dbUser) {
            console.error(
              "[auth] signIn denied: ensureAuthUser returned null for",
              user.email
            );
            return false;
          }
          user.id = dbUser.id;
          if (!dbUser.isActive) {
            console.error("[auth] signIn denied: user is inactive", user.email);
          }
          return dbUser.isActive;
        } catch (error) {
          // A string sends the browser there instead of signing in; Hub's
          // sign-in page explains this error code.
          if (error instanceof RegistrationClosedError) {
            return "/sign-in?error=RegistrationClosed";
          }
          console.error("[auth] signIn error in ensureAuthUser:", error);
          return false;
        }
      }

      if (!user) return false;

      // Block deactivated credential users (covers both password and OTP paths)
      if (user.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: user.id },
          select: { isActive: true },
        });
        if (dbUser && !dbUser.isActive) return false;
      }

      return true;
    },
  },

  trustHost: true,

  debug: process.env.NODE_ENV === "development",
};
