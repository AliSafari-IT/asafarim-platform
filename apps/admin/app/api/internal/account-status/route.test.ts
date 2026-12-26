import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@asafarim/db", () => ({ prisma: { user: { findUnique: vi.fn() } } }));

import { prisma } from "@asafarim/db";
import { GET } from "./route";

const findUnique = prisma.user.findUnique as unknown as ReturnType<typeof vi.fn>;

function request(query: string, token?: string) {
  return new Request(`https://admin.test/api/internal/account-status${query}`, {
    headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
  });
}

beforeEach(() => {
  process.env.INTERNAL_API_SECRET = "internal-secret";
  findUnique.mockReset().mockResolvedValue({
    isActive: true,
    userRoles: [{ role: { name: "admin" } }, { role: { name: "standard_user" } }],
  });
});
afterEach(() => {
  delete process.env.INTERNAL_API_SECRET;
});

describe("GET /api/internal/account-status — authentication", () => {
  it("404s without a bearer token, or with the wrong one", async () => {
    expect((await GET(request("?userId=u1"))).status).toBe(404);
    expect((await GET(request("?userId=u1", "nope"))).status).toBe(404);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("404s when INTERNAL_API_SECRET is unset, even for an empty bearer", async () => {
    delete process.env.INTERNAL_API_SECRET;
    expect((await GET(request("?userId=u1", ""))).status).toBe(404);
  });
});

describe("GET /api/internal/account-status", () => {
  it("returns only isActive, sessionVersion, role names and whether there is a second step, uncached", async () => {
    const response = await GET(request("?userId=u1", "internal-secret"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      account: { isActive: true, roles: ["admin", "standard_user"], hasSecondStep: false },
    });
    expect(findUnique.mock.calls[0]![0]).toMatchObject({ where: { id: "u1" } });
    expect(Object.keys(findUnique.mock.calls[0]![0].select)).toEqual([
      "isActive",
      "sessionVersion",
      "userRoles",
      "secondStep",
    ]);
  });

  it("reports a deactivated account as inactive", async () => {
    findUnique.mockResolvedValue({ isActive: false, userRoles: [{ role: { name: "admin" } }] });
    const body = await (await GET(request("?userId=u1", "internal-secret"))).json();
    expect(body).toEqual({ account: { isActive: false, roles: ["admin"], hasSecondStep: false } });
  });

  it("returns account null for an unknown user", async () => {
    findUnique.mockResolvedValue(null);
    const body = await (await GET(request("?userId=nobody", "internal-secret"))).json();
    expect(body).toEqual({ account: null });
  });

  it.each(["", "?userId=", "?userId=a%20b", `?userId=${"x".repeat(129)}`])(
    "400s on an invalid userId (%s)",
    async (query) => {
      expect((await GET(request(query, "internal-secret"))).status).toBe(400);
      expect(findUnique).not.toHaveBeenCalled();
    }
  );

  it("503s when the database can't answer", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    findUnique.mockRejectedValue(new Error("db down"));
    expect((await GET(request("?userId=u1", "internal-secret"))).status).toBe(503);
    log.mockRestore();
  });
});
