import type { Session } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccountStatusUnavailableError,
  createAccountStatusClient,
  hasCurrentRole,
  parseAccountStatusResponse,
  type AccountStatus,
  type AccountStatusLookup,
} from "./account-status";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let clock = 0;
const now = () => clock;
let fetchMock: ReturnType<typeof vi.fn>;

function client(overrides: Partial<Parameters<typeof createAccountStatusClient>[0]> = {}) {
  return createAccountStatusClient({
    baseUrl: "https://admin.test",
    secret: "internal-secret",
    ttlMs: 60_000,
    fetch: fetchMock as unknown as typeof fetch,
    now,
    ...overrides,
  });
}

beforeEach(() => {
  clock = 0;
  fetchMock = vi.fn(async () => json({ account: { isActive: true, roles: ["admin"] } }));
});

describe("createAccountStatusClient", () => {
  it("asks Admin's internal API with the bearer and the user id", async () => {
    expect(await client()("user 1")).toEqual({ isActive: true, roles: ["admin"] });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("https://admin.test/api/internal/account-status?userId=user+1");
    expect(init.headers).toEqual({ authorization: "Bearer internal-secret" });
    expect(init.cache).toBe("no-store");
  });

  it("answers from the cache within the TTL", async () => {
    const lookup = client();
    await lookup("u1");
    clock = 59_999;
    await lookup("u1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks again once the TTL has passed, and sees a demotion", async () => {
    const lookup = client();
    await lookup("u1");
    fetchMock.mockResolvedValueOnce(json({ account: { isActive: true, roles: ["standard_user"] } }));
    clock = 60_000;
    expect(await lookup("u1")).toEqual({ isActive: true, roles: ["standard_user"] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("caches per user", async () => {
    const lookup = client();
    await lookup("u1");
    await lookup("u2");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shares one request between concurrent callers", async () => {
    const lookup = client();
    await Promise.all([lookup("u1"), lookup("u1"), lookup("u1")]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("caches a deleted account as null", async () => {
    fetchMock.mockResolvedValue(json({ account: null }));
    const lookup = client();
    expect(await lookup("gone")).toBeNull();
    expect(await lookup("gone")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("evicts the least recently fetched account past maxEntries", async () => {
    const lookup = client({ maxEntries: 2 });
    await lookup("a");
    await lookup("b");
    await lookup("c"); // evicts a
    await lookup("b");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await lookup("a");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it.each([
    ["a non-2xx answer", async () => json({}, 404)],
    ["a network error", async () => Promise.reject(new TypeError("fetch failed"))],
    ["a malformed body", async () => json({ account: { isActive: "yes", roles: [] } })],
    ["a non-JSON body", async () => new Response("<html>", { status: 200 })],
  ])("throws AccountStatusUnavailableError on %s", async (_label, impl) => {
    fetchMock.mockImplementation(impl);
    await expect(client()("u1")).rejects.toBeInstanceOf(AccountStatusUnavailableError);
  });

  it("throws without a secret, and never sends a request", async () => {
    await expect(client({ secret: undefined })("u1")).rejects.toBeInstanceOf(AccountStatusUnavailableError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never answers a failure from an expired entry, and doesn't cache the failure", async () => {
    const lookup = client();
    await lookup("u1");
    clock = 60_000;
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(lookup("u1")).rejects.toBeInstanceOf(AccountStatusUnavailableError);
    expect(await lookup("u1")).toEqual({ isActive: true, roles: ["admin"] });
  });
});

describe("parseAccountStatusResponse", () => {
  it("returns only isActive and roles", () => {
    expect(
      parseAccountStatusResponse({ account: { isActive: false, roles: ["admin"], email: "x@y.z" } })
    ).toEqual({ isActive: false, roles: ["admin"] });
  });

  it("rejects a body without an account key", () => {
    expect(() => parseAccountStatusResponse({})).toThrow(AccountStatusUnavailableError);
  });
});

describe("hasCurrentRole", () => {
  const session = (roles: string[], isActive = true) =>
    ({ user: { id: "u1", roles, isActive }, expires: "" }) as unknown as Session;
  const answer = (status: AccountStatus | null): AccountStatusLookup => vi.fn(async () => status);

  it("lets a current admin in, and a superadmin for any role", async () => {
    expect(await hasCurrentRole(session(["admin"]), "admin", answer({ isActive: true, roles: ["admin"], hasSecondStep: false }))).toBe(true);
    expect(
      await hasCurrentRole(session(["superadmin"]), "admin", answer({ isActive: true, roles: ["superadmin"], hasSecondStep: false }))
    ).toBe(true);
  });

  it("refuses an admin who was demoted after signing in", async () => {
    const lookup = answer({ isActive: true, roles: ["standard_user"] });
    expect(await hasCurrentRole(session(["admin"]), "admin", lookup)).toBe(false);
  });

  it("refuses an admin who was deactivated after signing in", async () => {
    const lookup = answer({ isActive: false, roles: ["admin"] });
    expect(await hasCurrentRole(session(["admin"]), "admin", lookup)).toBe(false);
  });

  it("refuses an account that no longer exists", async () => {
    expect(await hasCurrentRole(session(["admin"]), "admin", answer(null))).toBe(false);
  });

  it("trusts the live roles, not the token's, in both directions", async () => {
    const lookup = answer({ isActive: true, roles: ["admin"], hasSecondStep: false });
    expect(await hasCurrentRole(session(["standard_user"]), "admin", lookup)).toBe(true);
  });

  it("refuses an admin whose session hasn't passed the second step", async () => {
    const lookup = answer({ isActive: true, roles: ["admin"], hasSecondStep: true });
    expect(await hasCurrentRole(session(["admin"]), "admin", lookup)).toBe(false);
    expect(await hasCurrentRole(session(["admin"]), "admin", answer({ isActive: true, roles: ["admin"] }))).toBe(false);
    const passed = { ...session(["admin"]), secondStepAt: Math.floor(Date.now() / 1000) };
    expect(await hasCurrentRole(passed, "admin", lookup)).toBe(true);
  });

  it("denies, and reports, when the lookup fails", async () => {
    const onError = vi.fn();
    const failure = new AccountStatusUnavailableError("down");
    const lookup: AccountStatusLookup = vi.fn(async () => Promise.reject(failure));
    expect(await hasCurrentRole(session(["admin"]), "admin", lookup, { onError })).toBe(false);
    expect(onError).toHaveBeenCalledWith(failure);
  });

  it("refuses without a lookup when there is no session or the token is already inactive", async () => {
    const lookup = answer({ isActive: true, roles: ["admin"] });
    expect(await hasCurrentRole(null, "admin", lookup)).toBe(false);
    expect(await hasCurrentRole(session(["admin"], false), "admin", lookup)).toBe(false);
    expect(lookup).not.toHaveBeenCalled();
  });
});
