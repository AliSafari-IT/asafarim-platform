import { E2E_PLATFORM_USER_ID, e2eDb, expect, test } from "./fixtures";

/** A CV whose scan or reading was cut off by a restart of the server. */

async function seedDocument(status: "QUARANTINED" | "EXTRACTING", minutesAgo: number) {
  const db = e2eDb();
  await db.workspace.deleteMany({ where: { platformUserId: E2E_PLATFORM_USER_ID } });
  const workspace = await db.workspace.create({ data: { platformUserId: E2E_PLATFORM_USER_ID } });
  const started = new Date(Date.now() - minutesAgo * 60_000);
  await db.candidateDocument.create({
    data: {
      workspaceId: workspace.id,
      storageKey: `e2e/${workspace.id}/cv.pdf`,
      originalFilename: "interrupted-cv.pdf",
      contentType: "application/pdf",
      byteSize: 2048,
      contentHash: "e2e",
      status,
      reasonCode: status === "QUARANTINED" ? "SCANNER_UNAVAILABLE" : null,
      extractionAttempts: status === "EXTRACTING" ? 1 : 0,
      extractionStartedAt: status === "EXTRACTING" ? started : null,
      uploadedAt: started,
    },
  });
}

test("an interrupted CV gets a button to try again", async ({ page }) => {
  await seedDocument("EXTRACTING", 11);
  await page.goto("/profile");
  const row = page.locator("li").filter({ hasText: "interrupted-cv.pdf" }).filter({ visible: true }).first();
  await expect(row.getByText("Interrupted", { exact: true })).toBeVisible();
  const answer = page.waitForResponse((response) => response.url().endsWith("/rescan"));
  await row.getByRole("button", { name: "try again" }).click();
  // No file is stored for it here, so reading it fails, but it is no longer stuck.
  expect((await answer).status()).toBe(200);
  await expect(row.getByText("could not be read", { exact: true })).toBeVisible();
});

test("a CV that is still being read has no button yet", async ({ page }) => {
  await seedDocument("EXTRACTING", 1);
  await page.goto("/profile");
  const row = page.locator("li").filter({ hasText: "interrupted-cv.pdf" }).filter({ visible: true }).first();
  await expect(row.getByText("refresh the page to try again")).toBeVisible();
  await expect(row.getByRole("button", { name: "try again" })).toHaveCount(0);
});

test("only a lost connection is called a connection problem", async ({ page }) => {
  await seedDocument("QUARANTINED", 1);
  await page.goto("/profile");
  const retry = page.getByRole("button", { name: "retry scan" }).filter({ visible: true }).first();

  await page.route("**/rescan", (route) =>
    route.fulfill({ status: 503, contentType: "text/html", body: "<!doctype html><title>Deploying…</title>" }),
  );
  await retry.click();
  await expect(page.getByText("ResuMatch did not answer properly.")).toBeVisible();
  await expect(page.getByText("Check your connection")).toHaveCount(0);

  await page.unroute("**/rescan");
  await page.route("**/rescan", (route) => route.abort());
  await retry.click();
  await expect(page.getByText("Check your connection")).toBeVisible();
});
