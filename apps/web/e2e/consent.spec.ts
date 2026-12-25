import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("statistics load only after consent, and stop when it is withdrawn", async ({ page }) => {
  let loads = 0;
  await page.route("https://analytics.asafarim.site/**", (route) => {
    loads += 1;
    return route.fulfill({ contentType: "text/javascript", body: "window.umami = { track() {} }" });
  });
  const umami = () => page.evaluate(() => "umami" in window);

  const otherSites: string[] = [];
  page.on("request", (request) => {
    const { protocol, hostname } = new URL(request.url());
    if (protocol.startsWith("http") && hostname !== "localhost") otherSites.push(hostname);
  });

  await page.goto("/", { waitUntil: "networkidle" });
  const accept = page.getByRole("button", { name: "Accept all" });
  await expect(accept).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);

  // Before a choice nobody else learns about the visit.
  expect(otherSites).toEqual([]);

  await page.getByRole("button", { name: "Refuse all" }).click();
  await expect(accept).toBeHidden();
  await page.goto("/about");
  await expect(accept).toBeHidden();
  expect(loads).toBe(0);

  await page.getByRole("button", { name: "Cookie settings" }).click();
  await accept.click();
  await expect.poll(umami).toBe(true);

  await page.getByRole("button", { name: "Cookie settings" }).click();
  await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Refuse all" }).click()]);
  expect(await umami()).toBe(false);
});

for (const [path, heading] of [
  ["/privacy", "Privacyverklaring: asafarim.com"],
  ["/cookies", "Cookiebeleid: asafarim.com"],
] as const) {
  test(`${path} follows the visitor's language and fits the screen`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "asafarim-lang", value: "nl-BE", url: baseURL! }]);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
