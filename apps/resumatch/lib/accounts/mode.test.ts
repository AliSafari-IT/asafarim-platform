import { describe, expect, it } from "vitest";
import { resolveAuthMode as resolve, safeReturnPath } from "./mode";

const resolveAuthMode = (env: Record<string, string | undefined>, appUrl: string, mailUnavailable: string | null) =>
  resolve(env, () => ({ appUrl, mailUnavailable }));

const SECRET = "x".repeat(32);
const URL_ = "https://resumatch.example/";
const own = { RESUMATCH_AUTH_MODE: "app-auth", AUTH_SECRET: SECRET };

describe("resolveAuthMode", () => {
  it("is the platform's sign-in unless it is switched", () => {
    expect(resolveAuthMode({}, URL_, "disabled")).toEqual({ kind: "platform" });
    expect(resolveAuthMode({ RESUMATCH_AUTH_MODE: "platform" }, URL_, "disabled")).toEqual({ kind: "platform" });
  });

  it("needs nothing else for the platform's sign-in, so a build works without an environment", () => {
    const never = () => {
      throw new Error("asked");
    };
    expect(resolve({}, never)).toEqual({ kind: "platform" });
  });

  it("switches to ResuMatch's own accounts, with a secret of its own", () => {
    const mode = resolveAuthMode(own, URL_, null);
    expect(mode).toMatchObject({ kind: "app-auth", origin: "https://resumatch.example", allowSignup: true, trustProxy: true });
    expect((mode as { secret: string }).secret).not.toContain(SECRET);
    expect(resolveAuthMode({ ...own, RESUMATCH_APP_AUTH_SECRET: "y".repeat(40) }, URL_, null)).toMatchObject({ secret: "y".repeat(40) });
    expect(resolveAuthMode({ ...own, RESUMATCH_ALLOW_SIGNUP: "false" }, URL_, null)).toMatchObject({ allowSignup: false });
  });

  it.each([
    ["an unknown value", { ...own, RESUMATCH_AUTH_MODE: "own" }, URL_, null],
    ["no secret", { RESUMATCH_AUTH_MODE: "app-auth" }, URL_, null],
    ["a short secret", { ...own, RESUMATCH_APP_AUTH_SECRET: "short" }, URL_, null],
    ["plain http", own, "http://resumatch.example", null],
    ["the one local address app-auth refuses", own, "http://[::1]:3012", null],
    ["no way to send codes", own, URL_, "disabled"],
    ["a flag that is neither true nor false", { ...own, RESUMATCH_ALLOW_SIGNUP: "maybe" }, URL_, null],
  ])("refuses to start with %s", (_name, env, url, mail) => {
    expect(() => resolveAuthMode(env, url, mail)).toThrow();
  });
});

describe("safeReturnPath", () => {
  it.each([
    ["/tailor?from=1", "/tailor?from=1"],
    ["//evil.example", "/workspace"],
    ["/\\evil.example", "/workspace"],
    ["https://evil.example", "/workspace"],
    ["/login?callbackUrl=/x", "/workspace"],
    [["/a", "/b"], "/workspace"],
    [undefined, "/workspace"],
  ])("%j becomes %s", (value, expected) => expect(safeReturnPath(value)).toBe(expected));
});
