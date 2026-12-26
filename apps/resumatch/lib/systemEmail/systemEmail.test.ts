import { renderEmail, starterTexts } from "@asafarim/email-templates";
import type { Session } from "next-auth";
import {
  AccountStatusUnavailableError,
  type AccountStatus,
  type AccountStatusLookup,
} from "@asafarim/auth/account-status";
import { describe, expect, it, vi } from "vitest";
import { emailAdminActor } from "./adminAccess";
import { resumatchEmailBrand } from "./brand";
import { RESUMATCH_EMAIL_CATALOG, RESUMATCH_EMAIL_LOCALES, emailLocaleFor } from "./catalog";

const brand = resumatchEmailBrand("https://resumatch.asafarim.com");

function welcome(locale: string, name = "Ali") {
  const spec = RESUMATCH_EMAIL_CATALOG.system.welcome;
  return renderEmail({
    catalog: RESUMATCH_EMAIL_CATALOG,
    brand,
    category: "system",
    locale,
    texts: starterTexts(RESUMATCH_EMAIL_CATALOG, "welcome"),
    name,
    variables: {},
    linkVariables: [],
    look: { tone: spec.tone ?? "none", logoMode: "default", logoSize: 120 },
    reason: spec.reason,
  });
}

describe("ResuMatch welcome e-mail", () => {
  it.each(RESUMATCH_EMAIL_LOCALES)("renders in %s with the name and a link to the app", (locale) => {
    const mail = welcome(locale);
    expect(mail.subject).toMatch(/ResuMatch/);
    expect(mail.text).toContain("Ali");
    expect(mail.html).toContain('href="https://resumatch.asafarim.com/"');
    expect(mail.text).not.toContain("{{");
  });

  it("reads well without a name", () => {
    const mail = welcome("en", "");
    expect(mail.text).toContain("Hi,");
  });

  it("can be switched off by staff", () => {
    expect(RESUMATCH_EMAIL_CATALOG.system.welcome.canSwitchOff).toBe(true);
  });
});

describe("emailLocaleFor", () => {
  it("keeps a language the catalogue has and falls back to English", () => {
    expect(emailLocaleFor("nl")).toBe("nl");
    expect(emailLocaleFor("fr-BE")).toBe("fr");
    expect(emailLocaleFor("lb")).toBe("en");
    expect(emailLocaleFor(null)).toBe("en");
  });
});

describe("emailAdminActor", () => {
  const session = (roles: string[], isActive = true) =>
    ({ user: { id: "u1", roles, isActive }, expires: "" }) as unknown as Session;
  const live = (status: AccountStatus | null): AccountStatusLookup => vi.fn(async () => status);
  const admin = live({ isActive: true, roles: ["admin"], hasSecondStep: false });

  it("lets current platform admins and superadmins in", async () => {
    expect(await emailAdminActor(session(["admin"]), admin)).toEqual({ type: "platform_user", id: "u1" });
    expect(
      await emailAdminActor(session(["superadmin"]), live({ isActive: true, roles: ["superadmin"], hasSecondStep: false })),
    ).not.toBeNull();
  });

  it("refuses everyone else, and a deactivated token", async () => {
    expect(await emailAdminActor(null, admin)).toBeNull();
    expect(await emailAdminActor(session(["standard_user"]), live({ isActive: true, roles: ["standard_user"] }))).toBeNull();
    expect(await emailAdminActor(session(["admin"], false), admin)).toBeNull();
  });

  it("refuses an admin demoted or deactivated since signing in", async () => {
    expect(await emailAdminActor(session(["admin"]), live({ isActive: true, roles: ["standard_user"] }))).toBeNull();
    expect(await emailAdminActor(session(["admin"]), live({ isActive: false, roles: ["admin"] }))).toBeNull();
    expect(await emailAdminActor(session(["admin"]), live(null))).toBeNull();
  });

  it("refuses when the platform can't confirm the account", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const down: AccountStatusLookup = vi.fn(async () => {
      throw new AccountStatusUnavailableError("account-status API responded 503");
    });
    expect(await emailAdminActor(session(["admin"]), down)).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
