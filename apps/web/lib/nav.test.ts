import { getServerTranslator } from "@asafarim/shared-i18n/server";
import { describe, expect, it } from "vitest";
import webDictionaries from "./i18n-dictionaries";
import { footerNavItems, primaryNavItems } from "./nav";
import { getListedTools, hasListedTools } from "./tools/catalogue";

const en = getServerTranslator("en", webDictionaries);

describe("primaryNavItems", () => {
  it("is the short portfolio navigation", () => {
    expect(primaryNavItems(en).map((i) => i.href)).toEqual(["/about", "/expertise", "/work", "/research", "/cv", "/contact"]);
  });

  it("is localized", () => {
    const nl = getServerTranslator("nl-BE", webDictionaries);
    expect(primaryNavItems(nl).find((i) => i.href === "/work")?.label).toBe("Projecten");
  });

  it("falls back to English in Luxembourgish, never to a raw key", () => {
    const lb = getServerTranslator("lb-LU", webDictionaries);
    for (const item of [...primaryNavItems(lb), ...footerNavItems(lb, { showTools: true })]) {
      expect(item.label).not.toMatch(/\w\.\w/);
    }
  });
});

describe("footerNavItems", () => {
  it("lists the studio, and the tools only while the catalogue has any", () => {
    const hrefs = (showTools: boolean) => footerNavItems(en, { showTools }).map((i) => i.href);
    expect(hrefs(true)).toEqual(expect.arrayContaining(["/studio", "/tools"]));
    expect(hrefs(false)).not.toContain("/tools");
  });

  it("localizes the Tools label", () => {
    const fr = getServerTranslator("fr-BE", webDictionaries);
    expect(footerNavItems(fr, { showTools: true }).find((i) => i.href === "/tools")?.label).toBe("Outils");
  });
});

describe("entry-point gating", () => {
  it("matches what the catalogue actually lists", () => {
    expect(hasListedTools()).toBe(getListedTools().length > 0);
  });
});
