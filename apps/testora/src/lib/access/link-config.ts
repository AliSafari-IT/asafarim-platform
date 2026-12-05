import "server-only";
import { resolveLinkSettings, type LinkSettings } from "./hub-link";

let cached: LinkSettings | null | undefined;

/**
 * The legacy-link settings from the environment (null = off). Read once; a half-configured setup throws. Always off in
 * app-auth mode: those accounts start fresh and are never linked to a Hub-era id (design § 1, out of scope).
 */
export function linkSettings(): LinkSettings | null {
  if (cached === undefined) {
    cached = process.env.TESTORA_AUTH_MODE?.trim() === "app-auth" ? null : resolveLinkSettings(process.env);
  }
  return cached;
}
