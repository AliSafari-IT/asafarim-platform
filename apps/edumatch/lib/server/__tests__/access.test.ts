import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const token = vi.hoisted(() => ({ value: null as object | null }));
const session = vi.hoisted(() => ({ value: null as object | null }));
vi.mock("next-auth/jwt", () => ({ getToken: vi.fn(async () => token.value) }));
vi.mock("@asafarim/auth", () => ({ auth: vi.fn(async () => session.value) }));

import { proxy } from "@/proxy";
import { getAuthedUser } from "../auth";

const visit = (path: string) =>
  proxy(new NextRequest(`https://edumatch.example${path}`));
const signIn = (...roles: string[]) => {
  token.value = { sub: "u1", roles };
  session.value = { user: { id: "u1", email: "a@b.co", roles } };
};

beforeEach(() => {
  token.value = null;
  session.value = null;
});

describe("an account that is not approved", () => {
  // The app gives these two roles by itself, so they must not open anything.
  beforeEach(() => signIn("guest", "edumatch_student", "edumatch_tutor"));

  it.each(["/student/learn", "/tutor", "/parent", "/onboarding", "/admin"])(
    "sees the waiting page at %s",
    async (path) => {
      const res = await visit(path);
      expect(res.headers.get("x-middleware-rewrite")).toBe(
        "https://edumatch.example/pending",
      );
    },
  );

  it.each(["/api/learning/briefs", "/api/uploads/presign", "/api/student/profile"])(
    "gets 403 from %s",
    async (path) => {
      expect((await visit(path)).status).toBe(403);
    },
  );

  it("still sees the public pages", async () => {
    for (const path of ["/", "/privacy", "/help/students", "/about-this-project"]) {
      expect((await visit(path)).headers.get("x-middleware-next")).toBe("1");
    }
  });

  it("is refused by the API routes themselves too", async () => {
    expect(await getAuthedUser()).toBeNull();
  });
});

it.each(["edumatch_approved", "edumatch_admin", "admin", "superadmin"])(
  "%s opens the app",
  async (role) => {
    signIn(role);
    expect((await visit("/student/learn")).headers.get("x-middleware-next")).toBe("1");
    expect((await getAuthedUser())?.id).toBe("u1");
  },
);

it("sends signed-out visitors to the sign-in page", async () => {
  expect((await visit("/student/learn")).headers.get("location")).toContain("/sign-in");
});
