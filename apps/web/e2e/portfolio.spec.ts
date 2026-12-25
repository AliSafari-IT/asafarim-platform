import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { refuseCookies } from "./refuse-cookies";

const PAGES = [
  "/",
  "/about",
  "/expertise",
  "/experience",
  "/work",
  "/work/rffm",
  "/work/immostory",
  "/research",
  "/publications",
  "/career",
  "/career/research-data-it",
  "/career/software-engineering",
  "/career/ai-engineering",
  "/cv",
  "/studio",
  "/studio/projects",
  "/studio/services",
  "/contact",
];

test.beforeEach(async ({ page, context, baseURL }) => {
  await refuseCookies(context, baseURL!);
  await page.route("https://analytics.asafarim.site/**", (route) => route.abort());
});

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

for (const path of PAGES) {
  test(`${path} is public, fits the screen and has one h1`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`portfolio pages have no serious accessibility violations (${theme})`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript((t) => localStorage.setItem("asafarim-theme", t), theme);
    for (const path of PAGES.filter((p) => !p.startsWith("/studio"))) {
      await page.goto(path);
      expect(await seriousViolations(page), path).toEqual([]);
    }
  });
}

test("the main navigation reaches every section", async ({ page, isMobile }) => {
  for (const [label, path] of [["About", "/about"], ["Expertise", "/expertise"], ["Projects", "/work"], ["Research", "/research"], ["CV", "/cv"], ["Contact", "/contact"]] as const) {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Primary" });
    if (isMobile) await nav.getByText("Menu").click();
    await nav.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }
});

test("the home page says who, what and how to get in touch without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  const main = page.getByRole("main");
  await expect(main.getByText("Ali Safari, PhD", { exact: true })).toBeVisible();
  await expect(main.getByText("Research Software Engineer · Full-Stack Developer · AI Application Developer")).toBeVisible();
  await expect(main.getByRole("link", { name: "View CV" }).first()).toBeVisible();
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("From scientific research to intelligent software.");
  await expect(main.getByRole("link", { name: "Research & Publications" })).toHaveAttribute("href", "/research");
  await expect(main.getByRole("link", { name: "Contact me" })).toBeVisible();
  await context.close();
});

test("the home page is translated from the locale cookie", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "asafarim-lang", value: "nl-BE", url: baseURL! }]);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Bekijk cv" }).first()).toBeVisible();
});

test("a tailored CV leads with its own competencies, and prints without the site around it", async ({ page }) => {
  await page.goto("/cv?profile=ai-engineering");
  await expect(page.getByText("AI Application Developer & Quality Engineer")).toBeVisible();
  await expect(page.locator("dt").first()).toHaveText("AI & Intelligent Automation");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("header.ui-shell__header")).toBeHidden();
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("professional pages end with the career call to action, the studio keeps its own", async ({ page }) => {
  for (const path of ["/", "/about", "/research", "/work/rffm", "/career/ai-engineering"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Let's bring science, data and technology together." })).toHaveCount(1);
  }
  await page.goto("/studio/services");
  await expect(page.getByRole("link", { name: "Discuss a project" })).toBeVisible();
});

test("the project directory filters and labels every project", async ({ page }) => {
  await page.goto("/studio/projects");
  const cards = page.getByRole("main").getByRole("listitem");
  const all = await cards.count();
  await page.getByRole("button", { name: /^Open source/ }).click();
  expect(await cards.count()).toBeLessThan(all);
  await page.goto("/studio/projects");
  await expect(page.getByText("Experimental", { exact: true }).first()).toBeVisible();
});

test("old addresses redirect", async ({ page }) => {
  await page.goto("/services");
  await expect(page).toHaveURL(/\/studio\/services$/);
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/work$/);
  expect((await page.goto("/work/nothing-here"))?.status()).toBe(404);
});

test("a shared link advertises its own page, not the home page", async ({ request }) => {
  for (const path of ["/expertise", "/cv", "/career/ai-engineering", "/studio/projects"]) {
    const html = await (await request.get(path)).text();
    expect(html, path).toMatch(new RegExp(`property="og:url" content="[^"]*${path}"`));
    expect(html, path).toMatch(/property="og:image" content="[^"]*\/opengraph-image/);
  }
});

test("the CV prints on white with the dark theme on", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("asafarim-theme", "dark"));
  await page.goto("/cv");
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});
