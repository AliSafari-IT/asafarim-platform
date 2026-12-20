import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ECOSYSTEM_APPS } from "../links";
import { AppSwitcher } from "./AppSwitcher";

describe("AppSwitcher ecosystem apps", () => {
  it("links every app over https to the host it shows", () => {
    for (const app of ECOSYSTEM_APPS) {
      expect(app.href, app.key).toBe(`https://${app.host}`);
    }
  });

  it("uses the apps' own domains", () => {
    const hosts = Object.fromEntries(ECOSYSTEM_APPS.map((app) => [app.key, app.host]));
    expect(hosts).toMatchObject({ rffm: "rffm.cloud", breinhap: "breinhap.com" });
  });

  it("lists RFFM in its own Research section, not under ASafariM OS", () => {
    const html = renderToStaticMarkup(<AppSwitcher links={[]} />);
    expect(html).toMatch(/aria-label="Research"[^]*href="https:\/\/rffm\.cloud"/);
    const os = html.slice(html.indexOf('aria-label="ASafariM OS"'), html.indexOf('aria-label="Research"'));
    expect(os).not.toContain("rffm.cloud");
  });
});
