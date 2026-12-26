import { encodeChoice } from "@asafarim/gdpr-be/consent";
import { gdpr } from "../content/gdpr";

/** A visitor who already refused optional cookies, so the banner does not cover the page. consent.spec.ts tests the banner. */
export const refusedCookies = {
  name: "gdpr_consent",
  value: encodeChoice({ id: "e2e", version: gdpr.version, at: new Date(), allowed: [] }),
  domain: "localhost",
  path: "/",
  expires: -1,
  httpOnly: false,
  secure: false,
  sameSite: "Lax" as const,
};
