import type { Page } from "@playwright/test";
import { E2E_PLATFORM_USER_ID, e2eDb, expect, openCvAppearance, seedTailoredResume, test } from "./fixtures";

/**
 * Publications and research activities: typed on the profile, saved as
 * entered, shown on a CV and hidden on that CV alone.
 */

const CV_ID = "e2e-research-cv";

const axePath = process.env.AXE_CORE_PATH;

/** WCAG check of both sections. Needs axe-core (AXE_CORE_PATH). */
async function axeViolations(page: Page): Promise<string[]> {
  await page.addScriptTag({ path: axePath! });
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (ctx: unknown) => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } }).axe;
    const { violations } = await axe.run({ include: [["#rm-sec-publications"], ["#rm-sec-research"]] });
    return violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`);
  });
}

test.beforeEach(async () => {
  await seedTailoredResume(CV_ID, "e2e-research-letter");
});

test("add a publication and a research activity on the profile", async ({ page }) => {
  await page.goto("/profile");
  const pubs = page.locator("#rm-sec-publications");
  await pubs.getByRole("button", { name: "+ Add publication" }).click();
  await pubs.getByLabel("Title").fill("Rainfall-runoff modelling in small catchments");
  await pubs.getByLabel("Authors").fill("Example, J., & Roe, R.");
  await pubs.getByLabel("Journal, conference or publisher").fill("Journal of Examples, 12(3), 1-10");
  await pubs.getByLabel("Published").fill("2016-04");
  const doi = pubs.getByLabel("DOI", { exact: true });
  await doi.fill("not a doi");
  await expect(pubs.getByText("Enter a DOI such as")).toBeVisible();
  await doi.fill("https://doi.org/10.1000/xyz123");
  await doi.blur();
  await expect(doi).toHaveValue("10.1000/xyz123");
  await pubs.getByLabel("Peer-reviewed").check();

  const research = page.locator("#rm-sec-research");
  await research.getByRole("button", { name: "+ Add activity" }).click();
  await research.getByLabel("Type").selectOption("grant");
  await research.getByLabel("Title").fill("PhD fellowship");
  await research.getByLabel("Organisation or funder").fill("Example Fund");

  await page.getByRole("button", { name: "Save and confirm" }).click();
  await expect(page.getByText("Saved and confirmed. This is now the version")).toBeVisible();
  const profile = await e2eDb().candidateProfile.findFirstOrThrow({
    where: { workspace: { platformUserId: E2E_PLATFORM_USER_ID } },
    include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
  });
  expect(profile.versions[0].content).toMatchObject({
    publications: [{ type: "journal_article", authors: "Example, J., & Roe, R.", doi: "10.1000/xyz123", peerReviewed: true }],
    research: [{ kind: "grant", title: "PhD fellowship", organization: "Example Fund" }],
  });
});

test("both sections pass the accessibility check in light and dark", async ({ page }) => {
  test.skip(!axePath, "AXE_CORE_PATH is not set");
  await page.goto("/profile");
  await page.locator("#rm-sec-publications").getByRole("button", { name: "+ Add publication" }).click();
  // Shows the error text too.
  await page.locator("#rm-sec-publications").getByLabel("DOI", { exact: true }).fill("not a doi");
  await page.locator("#rm-sec-research").getByRole("button", { name: "+ Add activity" }).click();
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => document.documentElement.setAttribute("data-theme", value), theme);
    // Card colours fade between themes; measure the settled ones.
    await page.waitForTimeout(400);
    expect(await axeViolations(page), theme).toEqual([]);
  }
});

test("a CV shows them, and can hide them without changing its content", async ({ page }) => {
  const row = await e2eDb().tailoredResume.findUniqueOrThrow({ where: { id: CV_ID } });
  const content = {
    ...(row.content as object),
    publications: [
      { type: "journal_article", title: "Rainfall-runoff modelling", authors: "Example, J.", venue: "Journal of Examples", publishedOn: "2016", doi: "10.1000/xyz123", url: null, peerReviewed: true },
      { type: "dataset", title: "Soil moisture dataset", authors: null, venue: "Zenodo", publishedOn: "2015", doi: null, url: "https://data.example.test/soil", peerReviewed: false },
    ],
    research: [{ kind: "project", title: "Catchment observatory", organization: "Example University", startedOn: "2012-10", endedOn: "2016", description: "Built the sensor data pipeline.", url: null }],
  };
  await e2eDb().tailoredResume.update({ where: { id: CV_ID }, data: { content } });

  await page.goto(`/tailor/${CV_ID}/preview`);
  const cv = page.getByTestId("cv").filter({ visible: true });
  await expect(cv.getByRole("link", { name: "doi:10.1000/xyz123" })).toHaveAttribute("href", "https://doi.org/10.1000/xyz123");
  await expect(cv.getByRole("heading", { name: "Datasets" })).toBeVisible();
  await expect(cv.getByText("Catchment observatory")).toBeVisible();

  await openCvAppearance(page);
  const toggle = page.getByTestId("cv-research-toggle").filter({ visible: true });
  // Downloads wait while the choice is being saved.
  const download = page.getByTestId("cv-download-button").filter({ visible: true });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**/api/tailor/${CV_ID}`, async (route) => {
    await held;
    await route.continue();
  });
  await toggle.click();
  await expect(download).toBeDisabled();
  release();
  await expect(download).toBeEnabled();
  await expect(cv.getByText("Rainfall-runoff modelling")).toHaveCount(0);
  await page.reload();
  await expect(cv.getByText("Catchment observatory")).toHaveCount(0);
  const saved = await e2eDb().tailoredResume.findUniqueOrThrow({ where: { id: CV_ID } });
  expect(saved.showResearch).toBe(false);
  expect(saved.content).toEqual(content);
});
