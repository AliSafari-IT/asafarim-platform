import type { BrowserContext } from "@playwright/test";
import { encodeChoice } from "@asafarim/gdpr-be/consent";
import { gdpr } from "../content/gdpr";

/** The visitor already refused optional cookies, so the banner does not cover the page. consent.spec.ts tests the banner. */
export async function refuseCookies(context: BrowserContext, url: string) {
  const value = encodeChoice({ id: "e2e", version: gdpr.version, at: new Date(), allowed: [] });
  await context.addCookies([{ name: "gdpr_consent", value, url }]);
}
