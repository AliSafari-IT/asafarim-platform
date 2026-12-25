import { renderEmail, starterTexts } from "@asafarim/email-templates";
import type { Session } from "next-auth";
import { describe, expect, it } from "vitest";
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

  it("lets platform admins and superadmins in", () => {
    expect(emailAdminActor(session(["admin"]))).toEqual({ type: "platform_user", id: "u1" });
    expect(emailAdminActor(session(["superadmin"]))).not.toBeNull();
  });

  it("refuses everyone else, and a deactivated admin", () => {
    expect(emailAdminActor(null)).toBeNull();
    expect(emailAdminActor(session(["standard_user"]))).toBeNull();
    expect(emailAdminActor(session(["admin"], false))).toBeNull();
  });
});
