import "server-only";
import { resolveLinkSettings, type LinkSettings } from "./hub-link";

let cached: LinkSettings | null | undefined;

/** The legacy-link settings from the environment (null = off). Read once; a half-configured setup throws. */
export function linkSettings(): LinkSettings | null {
  if (cached === undefined) cached = resolveLinkSettings(process.env);
  return cached;
}
