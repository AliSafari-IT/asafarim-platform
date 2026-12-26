import { createHmac } from "node:crypto";

/**
 * How ResuMatch signs people in.
 *
 * - `platform` (default): the shared ASafariM session through Hub, as before.
 * - `app-auth`: ResuMatch's own accounts, in its own database, with its own
 *   approval and limits. No other app or service has to be running.
 *
 * Chosen only by RESUMATCH_AUTH_MODE, so going back is a setting. Pure (env
 * in, settings out), so the choice is unit-tested.
 */
export interface OwnAccountsMode {
  kind: "app-auth";
  /** ResuMatch's public origin: passkeys, cookies and the same-origin check. */
  origin: string;
  /** Hashes codes and rate-limit keys. Changing it only voids pending codes. */
  secret: string;
  /** Anyone may register; a new account still waits for approval. */
  allowSignup: boolean;
  /** Behind Caddy: the client IP is the right-most X-Forwarded-For entry. */
  trustProxy: boolean;
}

export type AuthMode = { kind: "platform" } | OwnAccountsMode;

/** The two hosts app-auth accepts over http; not `[::1]`. */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)$/;

function flag(env: Record<string, string | undefined>, name: string): boolean {
  const value = env[name]?.trim().toLowerCase();
  if (!value || value === "true") return true;
  if (value === "false") return false;
  throw new Error(`${name} must be true or false`);
}

/** Only which way is chosen, for code that also runs outside Next.js (the eval scripts). */
export function authModeKind(env: Record<string, string | undefined>): AuthMode["kind"] {
  const wanted = env.RESUMATCH_AUTH_MODE?.trim();
  if (!wanted || wanted === "platform") return "platform";
  if (wanted !== "app-auth") throw new Error('RESUMATCH_AUTH_MODE must be "platform" (the default) or "app-auth"');
  return wanted;
}

/** Throws on a half-finished setup: that must stop the app, not sign people in to the wrong place. */
export function resolveAuthMode(
  env: Record<string, string | undefined>,
  /** Only asked when the own accounts are on: the default needs no complete environment (a build has none). */
  setup: () => { appUrl: string; mailUnavailable: string | null }
): AuthMode {
  if (authModeKind(env) === "platform") return { kind: "platform" };

  const { appUrl, mailUnavailable } = setup();
  const url = new URL(appUrl);
  if (url.protocol !== "https:" && !LOCAL_HOST.test(url.hostname)) {
    throw new Error("NEXT_PUBLIC_RESUMATCH_URL must be https for ResuMatch's own accounts (http only for localhost and 127.0.0.1)");
  }
  if (mailUnavailable) {
    throw new Error(
      `ResuMatch's own accounts send sign-in codes by e-mail, but sending is not set up (${mailUnavailable}). See RESUMATCH_EMAIL_TRANSPORT.`
    );
  }

  // Its own secret when set, else one derived one-way from AUTH_SECRET.
  let secret = env.RESUMATCH_APP_AUTH_SECRET?.trim();
  const base = env.AUTH_SECRET?.trim();
  if (!secret && base && base.length >= 32) {
    secret = createHmac("sha256", base).update("resumatch:app-auth:v1").digest("hex");
  }
  if (!secret || secret.length < 32) {
    throw new Error("RESUMATCH_APP_AUTH_SECRET (or AUTH_SECRET) of at least 32 characters is required for ResuMatch's own accounts");
  }

  return {
    kind: "app-auth",
    origin: url.origin,
    secret,
    allowSignup: flag(env, "RESUMATCH_ALLOW_SIGNUP"),
    trustProxy: flag(env, "RESUMATCH_TRUST_PROXY"),
  };
}

/** Only a path on this site, so the sign-in page can't send people elsewhere. */
export function safeReturnPath(value: string | string[] | undefined, fallback = "/workspace"): string {
  if (typeof value !== "string" || value.length > 2048) return fallback;
  // eslint-disable-next-line no-control-regex
  if (!/^\/(?![/\\])[^\s\\\u0000-\u001f\u007f]*$/.test(value)) return fallback;
  return /^\/(login|register)(?=$|[/?#])/.test(value) ? fallback : value;
}
