import { test, expect } from "@playwright/test";
import { ADMIN_STORAGE_STATE } from "./global-setup";
import { refusedCookies } from "./refuse-cookies";

/**
 * EduMatch only opens for accounts an administrator approved. Uses its own
 * seeded student, because the other specs share student 01, and ends with that
 * student approved again.
 */
const STUDENT_EMAIL = "asafarim+edustudent02@gmail.com";
const HUB_URL = process.env.PLAYWRIGHT_HUB_URL || "http://localhost:3001";

test("an administrator lets a person in and out of EduMatch", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const admin = await (
    await browser.newContext({ storageState: ADMIN_STORAGE_STATE })
  ).newPage();
  const student = await (await browser.newContext()).newPage();
  await student.context().addCookies([refusedCookies]);

  await admin.goto("/admin/users");
  await admin.getByRole("textbox").first().fill(STUDENT_EMAIL);
  const row = admin.getByRole("row").filter({ hasText: STUDENT_EMAIL });
  await row.getByRole("link").click();
  await admin.getByRole("button", { name: "Remove access" }).click();
  const approve = admin.getByRole("button", { name: "Approve" });
  await expect(approve).toBeVisible();

  await student.goto(`${HUB_URL}/sign-in`);
  await student.locator("#identifier").fill(STUDENT_EMAIL);
  await student
    .locator("#password")
    .fill(process.env.EDUMATCH_SEED_USERS_PASSWORD!);
  await student.getByRole("button", { name: /sign in/i }).click();
  await student.waitForURL((url) => !url.pathname.startsWith("/sign-in"));

  await student.goto("/student");
  const waiting = student.getByRole("heading", { name: "Waiting for approval" });
  await expect(waiting).toBeVisible();
  const api = await student.request.get("/api/learning/briefs");
  expect(api.status()).toBe(403);

  await approve.click();
  await expect(
    admin.getByRole("button", { name: "Remove access" })
  ).toBeVisible();

  // Same address, no new sign-in: the page opens by itself.
  await student.goto("/student");
  await expect(
    student.getByRole("heading", { name: "My Inquiries" })
  ).toBeVisible({ timeout: 20_000 });
});
