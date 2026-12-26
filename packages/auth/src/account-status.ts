import type { Session } from "next-auth";
import { rolesInclude } from "./roles";
import { rolesAfterSecondStep } from "./second-step-rules";

/**
 * The account's current standing, read live instead of from the JWT.
 *
 * `session.user.roles` and `session.user.isActive` are written into the
 * Auth.js token at sign-in, so on their own they say what the account was
 * when the cookie was minted. An admin gate that trusts them keeps a
 * demoted or deactivated admin in until the token expires.
 *
 * Apps on the platform database get a fresh value from Auth.js itself.
 * Apps on their own isolated database (ResuMatch, Testora, TasksAI, …) have
 * no `DATABASE_URL` and must not gain one, so this module asks Admin's
 * internal account-status API instead, through the shared
 * INTERNAL_API_SECRET bearer, the same way `@asafarim/settings-client`
 * reads platform settings.
 *
 * Deliberately free of `@asafarim/db` and of any Next.js runtime import, so
 * an isolated app can use it without loading the platform Prisma client.
 */

export const ACCOUNT_STATUS_API_PATH = "/api/internal/account-status";

/** What the API returns about an account: nothing else, no personal data. */
export interface AccountStatus {
  isActive: boolean;
  roles: string[];
  /** Sessions issued under a lower number have ended. Absent from an Admin that predates it. */
  sessionVersion?: number;
  /** Admin roles need a code from the account's authenticator app. Absent from an Admin that predates it, and then taken as true. */
  hasSecondStep?: boolean;
}

/** Wire shape of `GET /api/internal/account-status?userId=…`. `null`: no such account. */
export interface AccountStatusWireResponse {
  account: AccountStatus | null;
}

/** Thrown when the account's current standing can't be established. */
export class AccountStatusUnavailableError extends Error {
  /** Not asked again: a lookup failed less than `backoffMs` ago. */
  readonly backingOff: boolean;

  constructor(message: string, options?: { cause?: unknown; backingOff?: boolean }) {
    super(message, options);
    this.name = "AccountStatusUnavailableError";
    this.backingOff = options?.backingOff ?? false;
  }
}

/**
 * Returns the account's current standing, `null` when the account no longer
 * exists, or throws `AccountStatusUnavailableError` when it can't tell.
 */
export type AccountStatusLookup = (userId: string) => Promise<AccountStatus | null>;

export interface AccountStatusClientOptions {
  /** Admin's base URL, e.g. process.env.NEXT_PUBLIC_ADMIN_URL. */
  baseUrl: string;
  /** The shared INTERNAL_API_SECRET bearer. Without it every lookup fails. */
  secret: string | undefined;
  /**
   * How long an answer is reused: the longest a demotion or deactivation
   * can go unnoticed. Default 60 s.
   */
  ttlMs?: number;
  /** Most accounts kept in the cache; the oldest is evicted past it. Default 1000. */
  maxEntries?: number;
  /** Per-request timeout. Default 3 s. */
  timeoutMs?: number;
  /**
   * After a failed request, fail at once for this long instead of making every
   * caller wait for the next one. Cached answers are still given. Default 0.
   */
  backoffMs?: number;
  /** Injected for tests. */
  fetch?: typeof fetch;
  now?: () => number;
}

export function parseAccountStatusResponse(body: unknown): AccountStatus | null {
  if (!body || typeof body !== "object" || !("account" in body)) {
    throw new AccountStatusUnavailableError("malformed account-status response");
  }
  const account = (body as { account: unknown }).account;
  if (account === null) return null;
  if (
    !account ||
    typeof account !== "object" ||
    typeof (account as AccountStatus).isActive !== "boolean" ||
    !Array.isArray((account as AccountStatus).roles) ||
    !(account as AccountStatus).roles.every((role) => typeof role === "string")
  ) {
    throw new AccountStatusUnavailableError("malformed account-status response");
  }
  const { isActive, roles, sessionVersion, hasSecondStep } = account as AccountStatus;
  return {
    isActive,
    roles: [...roles],
    ...(typeof sessionVersion === "number" ? { sessionVersion } : {}),
    ...(typeof hasSecondStep === "boolean" ? { hasSecondStep } : {}),
  };
}

/**
 * A lookup backed by Admin's internal account-status API, with a per-process
 * TTL cache keyed by user id. A failed request is never cached and never
 * answered from an expired entry: the caller gets the error and decides.
 */
export function createAccountStatusClient(options: AccountStatusClientOptions): AccountStatusLookup {
  const ttlMs = options.ttlMs ?? 60_000;
  const maxEntries = Math.max(1, options.maxEntries ?? 1_000);
  const timeoutMs = options.timeoutMs ?? 3_000;
  const backoffMs = options.backoffMs ?? 0;
  let retryAt = 0;
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? Date.now;

  const cache = new Map<string, { status: AccountStatus | null; fetchedAt: number }>();
  const inflight = new Map<string, Promise<AccountStatus | null>>();

  async function load(userId: string): Promise<AccountStatus | null> {
    if (!options.secret) {
      throw new AccountStatusUnavailableError("INTERNAL_API_SECRET is not set");
    }
    const url = new URL(ACCOUNT_STATUS_API_PATH, options.baseUrl);
    url.searchParams.set("userId", userId);

    let response: Response;
    try {
      response = await doFetch(url, {
        headers: { authorization: `Bearer ${options.secret}` },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
    } catch (error) {
      throw new AccountStatusUnavailableError("account-status API unreachable", { cause: error });
    }
    if (!response.ok) {
      throw new AccountStatusUnavailableError(`account-status API responded ${response.status}`);
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      throw new AccountStatusUnavailableError("malformed account-status response", { cause: error });
    }
    const status = parseAccountStatusResponse(body);

    // Re-insert so Map order tracks recency, then evict the oldest.
    cache.delete(userId);
    cache.set(userId, { status, fetchedAt: now() });
    while (cache.size > maxEntries) {
      const oldest = cache.keys().next().value as string;
      cache.delete(oldest);
    }
    return status;
  }

  return async function getAccountStatus(userId: string) {
    const hit = cache.get(userId);
    if (hit && now() - hit.fetchedAt < ttlMs) return hit.status;

    // One request per account at a time; concurrent callers share it.
    let pending = inflight.get(userId);
    if (!pending) {
      if (now() < retryAt) {
        throw new AccountStatusUnavailableError("account-status API failed moments ago", { backingOff: true });
      }
      pending = load(userId)
        .catch((error: unknown) => {
          retryAt = now() + backoffMs;
          throw error;
        })
        .finally(() => inflight.delete(userId));
      inflight.set(userId, pending);
    }
    return pending;
  };
}

export interface CurrentRoleOptions {
  /** Called when the lookup fails, for logging. Access is denied either way. */
  onError?: (error: unknown) => void;
}

/**
 * `hasRole`, checked against the account's current standing instead of the
 * token's. For admin-only gates: it fails closed, so a lookup that can't
 * answer denies access (and reports through `onError`).
 *
 * A token that already says the account is inactive is refused without a
 * lookup; a token can't grant what the live record doesn't have.
 */
export async function hasCurrentRole(
  session: Session | null,
  role: string | string[],
  lookup: AccountStatusLookup,
  options: CurrentRoleOptions = {}
): Promise<boolean> {
  const userId = session?.user?.id;
  if (!userId || session.user.isActive === false) return false;

  let status: AccountStatus | null;
  try {
    status = await lookup(userId);
  } catch (error) {
    options.onError?.(error);
    return false;
  }
  if (!status?.isActive) return false;
  // Not told whether there is a second step: assume there is one.
  const { roles } = rolesAfterSecondStep(status.roles, status.hasSecondStep !== false, session.secondStepAt);
  return rolesInclude(roles, role);
}
