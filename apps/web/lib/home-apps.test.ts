import { describe, expect, it } from "vitest";
import webDictionaries from "./i18n-dictionaries";
import {
  HOME_APPS,
  OWN_DOMAIN_APPS,
  PLATFORM_APPS,
  appHost,
} from "../content/apps";

const LOCALES = ["en", "nl", "fr", "de", "lb"] as const;

describe("home page apps", () => {
  it("have unique keys and addresses", () => {
    expect(new Set(HOME_APPS.map((a) => a.key)).size).toBe(HOME_APPS.length);
    expect(new Set(HOME_APPS.map((a) => a.href)).size).toBe(HOME_APPS.length);
  });

  it("link over https to a bare origin", () => {
    for (const app of HOME_APPS) {
      const url = new URL(app.href);
      expect(url.protocol, app.key).toBe("https:");
      expect(`${url.origin}`, app.key).toBe(app.href);
    }
  });

  it("use an app's own domain, not an asafarim.com subdomain", () => {
    for (const app of OWN_DOMAIN_APPS) {
      expect(appHost(app.href), app.key).not.toMatch(/\.asafarim\.com$/);
    }
    for (const app of PLATFORM_APPS) {
      expect(appHost(app.href), app.key).toMatch(/\.asafarim\.com$/);
    }
    expect(HOME_APPS.map((a) => a.href)).not.toContain(
      "https://testora.asafarim.com"
    );
  });

  it.each(LOCALES)("are described in %s", (locale) => {
    const dict = webDictionaries[locale] ?? {};
    const keys = [
      "web.home.apps.kicker",
      "web.home.apps.heading1",
      "web.home.apps.heading2",
      "web.home.apps.body",
      "web.home.apps.ownDomain",
      "web.home.apps.platform",
      ...HOME_APPS.map((a) => `web.home.apps.${a.key}.desc`),
    ];
    for (const key of keys) expect(dict[key], `${locale}: ${key}`).toBeTruthy();
  });

  it.each(LOCALES)("agree with the Around the web card in %s: asafarim.be is DevTools", (locale) => {
    const devtools = HOME_APPS.find((a) => a.href === "https://asafarim.be");
    expect(devtools?.name).toBe("ASafariM DevTools");
    const desc = webDictionaries[locale]?.["web.home.sites.asafarimBe.desc"] ?? "";
    expect(desc).toContain("ASafariM DevTools");
  });
});
