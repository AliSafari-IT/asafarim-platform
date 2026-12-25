import { readdirSync } from "node:fs";
import path from "node:path";
import { checkConfig } from "@asafarim/gdpr-be";
import { consentConfig, optionalCategories } from "@asafarim/gdpr-be/consent";
import { cookiePolicy, privacyNotice, toMarkdown } from "@asafarim/gdpr-be/documents";
import { LOCALE_COOKIE } from "@asafarim/shared-i18n";
import { describe, expect, it } from "vitest";
import { gdpr, legalLanguage, shortVersion } from "../../content/gdpr";
import { isCountedPage } from "../analytics";
import { MINOR_CONSENT_AGE_BY_COUNTRY } from "../consent-age";

describe("the GDPR config of EduMatch", () => {
  it("has a text in every language and only the known open points", () => {
    const open = checkConfig(gdpr, new Date("2026-12-26")).map((finding) => finding.where);
    // The enterprise number is still to be filled in. The other two need a lawyer: health data and children.
    expect(open).toEqual(["controller.enterpriseNumber", "processing[learning-support]", "offeredToChildren"]);
  });

  it("lists the cookies that the code sets and asks consent for statistics only", () => {
    const names = gdpr.cookies.map((cookie) => cookie.name);
    expect(names).toEqual(expect.arrayContaining([LOCALE_COOKIE, "theme", "__Secure-authjs.session-token"]));
    expect(optionalCategories(consentConfig(gdpr))).toEqual(["analytics"]);
  });

  it("names every outside company, and the ages the code uses, in every language", () => {
    for (const language of gdpr.languages) {
      const notice = toMarkdown(privacyNotice(gdpr, language));
      for (const company of ["OpenAI", "Anthropic", "Google", "Stripe", "Resend", "DigitalOcean"]) {
        expect(notice).toContain(company);
      }
      for (const age of new Set(Object.values(MINOR_CONSENT_AGE_BY_COUNTRY))) {
        expect(notice).toContain(String(age));
        expect(shortVersion[language].points[0]).toContain(String(age));
      }
      expect(toMarkdown(cookiePolicy(gdpr, language))).toContain("Umami");
    }
    expect(["en", "nl-BE", "fr-LU", "de-BE", "lb-LU"].map(legalLanguage)).toEqual(["en", "nl", "fr", "de", "en"]);
  });
});

describe("statistics", () => {
  it("count the public pages and never the pages of students, parents, tutors or admins", () => {
    for (const page of ["/", "/privacy", "/help/students/first-question"]) expect(isCountedPage(page)).toBe(true);
    for (const page of ["/student/inquiry/abc", "/parent", "/tutors/abc", "/admin", "/onboarding", "/helper"]) {
      expect(isCountedPage(page)).toBe(false);
    }
  });

  it("are decided for every page folder, so a new one is a choice", () => {
    const folders = readdirSync(path.join(__dirname, "../../app"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("(") && entry.name !== "api")
      .map((entry) => entry.name);
    expect(folders.filter((name) => isCountedPage(`/${name}`)).sort()).toEqual(["about-this-project", "docs", "help"]);
  });
});
