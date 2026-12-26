import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const getSession = vi.hoisted(() => vi.fn());
vi.mock("next-auth/react", () => ({ getSession }));

import { isSecondStepPending, navigateAfterSignIn } from "./navigate-after-sign-in";

const assign = vi.fn();
let href = "";
const router = { push: vi.fn(), refresh: vi.fn() };

beforeEach(() => {
  href = "";
  vi.stubGlobal("window", {
    location: {
      assign,
      get href() {
        return href;
      },
      set href(value: string) {
        href = value;
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("navigateAfterSignIn", () => {
  it.each(["/oidc/continue", "/oidc/continue?ticket=x"])(
    "%s is a full page navigation, with no router calls",
    (url) => {
      navigateAfterSignIn(url, router);
      expect(assign).toHaveBeenCalledTimes(1);
      expect(assign).toHaveBeenCalledWith(url);
      expect(router.push).not.toHaveBeenCalled();
      expect(router.refresh).not.toHaveBeenCalled();
      expect(href).toBe("");
    }
  );

  it("an ordinary Hub path uses the router, and no location call", () => {
    navigateAfterSignIn("/dashboard", router);
    expect(router.push).toHaveBeenCalledWith("/dashboard");
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
    expect(href).toBe("");
  });

  it("an absolute trusted URL sets location.href, with no router calls", () => {
    navigateAfterSignIn("https://web.asafarim.com/x", router);
    expect(href).toBe("https://web.asafarim.com/x");
    expect(assign).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("only the /oidc/ prefix is special: /oidcish and /x/oidc/ use the router", () => {
    navigateAfterSignIn("/oidcish", router);
    navigateAfterSignIn("/x/oidc/continue", router);
    expect(router.push).toHaveBeenCalledTimes(2);
    expect(assign).not.toHaveBeenCalled();
  });

  it("an admin who still needs a code goes to that page first, with the destination kept", () => {
    navigateAfterSignIn("https://admin.asafarim.com/", router, true);
    expect(assign).toHaveBeenCalledWith("/second-step?callbackUrl=https%3A%2F%2Fadmin.asafarim.com%2F");
    expect(router.push).not.toHaveBeenCalled();
    expect(href).toBe("");
  });
});

describe("isSecondStepPending", () => {
  it.each([[{ secondStepPending: true }, true], [{}, false], [null, false]])("session %j: %s", async (session, pending) => {
    getSession.mockResolvedValue(session);
    expect(await isSecondStepPending()).toBe(pending);
  });
});
