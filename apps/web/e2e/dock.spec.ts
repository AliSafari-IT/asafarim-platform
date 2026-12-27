import { expect, test, type Page } from "@playwright/test";
import { refuseCookies } from "./refuse-cookies";

test.beforeEach(async ({ page, context, baseURL, isMobile }) => {
  test.skip(isMobile, "the dock is hidden on a phone; the last test covers that");
  await refuseCookies(context, baseURL!);
  await page.route("https://analytics.asafarim.site/**", (route) => route.abort());
  // Too low for all the apps, so the dock scrolls.
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/");
});

const dock = (page: Page) => page.getByRole("navigation", { name: "Apps", exact: true });
const scroller = (page: Page) => page.locator(".app-dock__scroller");
const scrollTop = (page: Page) => scroller(page).evaluate((el) => el.scrollTop);
const up = (page: Page) => page.locator(".app-dock__chevron--up");
const down = (page: Page) => page.locator(".app-dock__chevron--down");

test("the dock starts below the header and stays there while the page scrolls", async ({ page }) => {
  const header = (await page.locator(".ui-shell__header").boundingBox())!;
  for (const y of [0, 1500]) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    // The header is up to 3px taller when signed in; the dock leaves room for that.
    await expect.poll(async () => (await dock(page).boundingBox())!.y).toBe(64);
    expect(header.height).toBeLessThanOrEqual(64);
    expect(header.height).toBeGreaterThan(56);
  }
});

test("a logo shows its name beside the dock on hover and links to the app", async ({ page }) => {
  const link = dock(page).getByRole("link", { name: "TimelineAI" });
  await expect(link).toHaveAttribute("href", "https://tlai.asafarim.com");
  await link.hover();
  const tip = page.locator(".app-dock__tip span");
  await expect(tip).toHaveText("TimelineAI");
  const box = (await tip.boundingBox())!;
  const bar = (await scroller(page).boundingBox())!;
  expect(box.x + box.width).toBeGreaterThan(bar.x + bar.width);
  // Nothing of the page lies over it, and the scrolling list does not cut it off.
  const onTop = await page.evaluate(
    ([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest(".app-dock__tip")),
    [box.x + box.width - 3, box.y + box.height / 2] as const
  );
  expect(onTop).toBe(true);
});

test("a category is an icon that shows its name on hover", async ({ page }) => {
  for (const name of ["Subdomains", "Own domains", "Android apps"]) {
    const category = dock(page).getByRole("button", { name });
    await expect(category).toHaveText("");
    await category.scrollIntoViewIfNeeded();
    await category.hover();
    await expect(page.locator(".app-dock__tip")).toHaveText(name);
    await expect(dock(page).getByRole("list", { name })).toBeVisible();
  }
});

test("the dock scrolls by itself, with chevrons only where there is more", async ({ page }) => {
  await expect(up(page)).toHaveCount(0);
  await dock(page).getByRole("link", { name: "TimelineAI" }).hover();
  await page.mouse.wheel(0, 120);
  await expect.poll(() => scrollTop(page)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(up(page)).toBeVisible();
  await expect(down(page)).toBeVisible();

  while (await down(page).count()) {
    const before = await scrollTop(page);
    await down(page).click();
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(before);
    await page.waitForTimeout(500);
  }
  await expect(dock(page).getByRole("link", { name: "IGS-Pharma" })).toBeInViewport({ ratio: 1 });

  await up(page).click();
  await expect(down(page)).toBeVisible();
});

test("the keyboard reaches every app, and can skip them all", async ({ page }) => {
  await page.getByRole("link", { name: "Skip the apps" }).focus();
  await page.keyboard.press("Tab");
  await expect(dock(page).getByRole("button", { name: "Subdomains" })).toBeFocused();
  await expect(page.locator(".app-dock__tip")).toHaveText("Subdomains");
  await page.keyboard.press("Tab");
  await expect(dock(page).getByRole("link", { name: "Hub" })).toBeFocused();
  await expect(page.locator(".app-dock__tip")).toHaveText("Hub");
  await page.keyboard.press("End");
  const last = dock(page).getByRole("link", { name: "IGS-Pharma" });
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(page.locator(".app-dock__tip")).toHaveCount(0);

  await page.getByRole("link", { name: "Skip the apps" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("main").getByRole("link", { name: "View CV" }).first()).toBeFocused();
});

test("the dock leaves a phone and the printed page alone", async ({ page }) => {
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".ui-shell__side")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dock(page)).toBeHidden();
});
