import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// A new visitor, who has not chosen yet.
test.use({ storageState: { cookies: [], origins: [] } });

test("the cookie banner asks once, is accessible, and opens again from the footer", async ({ page }) => {
  await page.goto("/help");
  const refuse = page.getByRole("button", { name: "Refuse all" });
  await expect(refuse).toBeVisible();
  await expect(page.getByRole("button", { name: "Accept all" })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((violation) => violation.id)).toEqual([]);

  await refuse.click();
  await expect(refuse).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(refuse).toBeHidden();

  // Retried, because a click before the page is interactive does nothing.
  await expect(async () => {
    await page.getByRole("button", { name: "Cookie settings" }).click({ timeout: 1000 });
    await expect(refuse).toBeVisible({ timeout: 1000 });
  }).toPass();
});

for (const [path, heading] of [
  ["/privacy", "Privacyverklaring: EduMatch"],
  ["/cookies", "Cookiebeleid: EduMatch"],
] as const) {
  test(`${path} follows the visitor's language, fits the screen and is accessible`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "asafarim-lang", value: "nl-BE", url: baseURL! }]);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((violation) => violation.id)).toEqual([]);
  });
}
