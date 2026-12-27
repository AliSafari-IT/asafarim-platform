import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HOME_APPS, appHost } from "../content/apps";
import { dockGroups } from "../content/dock";
import webDictionaries from "./i18n-dictionaries";

const LOCALES = ["en", "nl", "fr", "de", "lb"] as const;
const web = path.resolve(__dirname, "..");
const groups = dockGroups((key) => key);
const ids = (id: string) => groups.find((g) => g.id === id)!.apps.map((a) => a.id);

/** Where the apps of this repository keep the logo that the dock copies. */
const SOURCES: Record<string, string> = {
  hub: "hub/public/favicon.svg",
  vionto: "vionto/public/favicon.svg",
  timelineai: "timelineai/public/icon.svg",
  edumatch: "edumatch/public/favicon.svg",
  tasksai: "tasks-ai/public/favicon.svg",
  resumatch: "resumatch/public/favicon.svg",
  appbuilder: "appbuilder/public/favicon.svg",
  showcase: "showcase/public/favicon.svg",
  labs: "labs/public/favicon.svg",
  testora: "testora/public/icon.svg",
};

describe("app dock", () => {
  it("lists every app of the directory once, at its own address", () => {
    const shown = groups.flatMap((g) => g.apps);
    expect(shown.map((a) => a.id).sort()).toEqual(HOME_APPS.map((a) => a.key).sort());
    for (const app of shown) expect(app.href).toBe(HOME_APPS.find((a) => a.key === app.id)!.href);
  });

  it("puts each app in the right category", () => {
    expect(ids("android")).toEqual(["breinhap", "igsPharma"]);
    for (const app of groups[0]!.apps) expect(appHost(app.href)).toMatch(/\.asafarim\.com$/);
    for (const app of groups[1]!.apps) expect(appHost(app.href)).not.toMatch(/\.asafarim\.com$/);
  });

  it("has a logo for every app, the same as the app itself uses", () => {
    for (const app of HOME_APPS) expect(existsSync(path.join(web, "public", app.icon)), app.key).toBe(true);
    for (const [key, source] of Object.entries(SOURCES)) {
      const copy = readFileSync(path.join(web, `public/app-icons/${key}.svg`), "utf8");
      expect(copy, key).toBe(readFileSync(path.join(web, "..", source), "utf8"));
    }
  });

  it.each(LOCALES)("has its headings in %s", (locale) => {
    for (const key of ["label", "skip", "subdomains", "ownDomains", "android"])
      expect(webDictionaries[locale]?.[`web.dock.${key}`], key).toBeTruthy();
  });
});
