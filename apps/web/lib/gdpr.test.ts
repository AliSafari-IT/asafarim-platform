import { checkConfig } from "@asafarim/gdpr-be";
import { consentConfig, optionalCategories } from "@asafarim/gdpr-be/consent";
import { cookiePolicy, privacyNotice, toMarkdown } from "@asafarim/gdpr-be/documents";
import { LOCALE_COOKIE } from "@asafarim/shared-i18n";
import { describe, expect, it } from "vitest";
import { gdpr, legalLanguage } from "../content/gdpr";

describe("the GDPR config of asafarim.com", () => {
  it("has no errors and a text in every language", () => {
    const open = checkConfig(gdpr, new Date("2026-12-26")).map((finding) => finding.where);
    // Waiting for the enterprise number. Remove this entry once it is filled in.
    expect(open).toEqual(["controller.enterpriseNumber"]);
  });

  it("lists the cookies that the code sets", () => {
    const names = gdpr.cookies.map((cookie) => cookie.name);
    expect(names).toEqual(expect.arrayContaining([LOCALE_COOKIE, "asafarim-theme", "__Secure-authjs.session-token"]));
  });

  it("asks consent for statistics only", () => {
    expect(optionalCategories(consentConfig(gdpr))).toEqual(["analytics"]);
  });

  it("makes both documents in every language, with English for Luxembourgish", () => {
    expect(["en", "nl-BE", "fr-LU", "de-BE", "lb-LU"].map(legalLanguage)).toEqual(["en", "nl", "fr", "de", "en"]);
    for (const language of gdpr.languages) {
      expect(toMarkdown(privacyNotice(gdpr, language))).toContain("Anthropic");
      expect(toMarkdown(cookiePolicy(gdpr, language))).toContain("Umami");
    }
  });
});
