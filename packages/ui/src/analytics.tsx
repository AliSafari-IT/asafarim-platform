/**
 * Umami Cloud analytics for every ASafariM app.
 *
 * Server-safe on purpose (no "use client"), like ThemeScript: render it in the
 * root layout's <head> so the tag exists only in the SSR HTML.
 *
 * Configuration (read at request time on the server, so no rebuild needed):
 * - UMAMI_WEBSITE_ID  — the Umami website id. Defaults to the shared ASafariM
 *   website. Set it to an empty string to turn tracking off for an app.
 * - UMAMI_SCRIPT_URL  — the tracker script. Defaults to Umami Cloud.
 * - UMAMI_DOMAINS     — optional comma-separated hostnames; when set, the
 *   tracker only counts visits on those hosts (Umami's data-domains).
 *
 * Only rendered in production builds, so `next dev` never sends page views.
 *
 * CSP: an app with its own Content-Security-Policy must allow
 * UMAMI_SCRIPT_ORIGIN in script-src (or pass `nonce` under strict-dynamic)
 * and UMAMI_COLLECT_ORIGIN in connect-src — the Cloud tracker posts to
 * gateway.umami.is, not to the script's own host.
 */

export const DEFAULT_UMAMI_WEBSITE_ID = "e7efaf01-0f6e-466a-98d5-05cd9bf580e5";
export const DEFAULT_UMAMI_SCRIPT_URL = "https://cloud.umami.is/script.js";
export const UMAMI_SCRIPT_ORIGIN = "https://cloud.umami.is";
export const UMAMI_COLLECT_ORIGIN = "https://gateway.umami.is";

export interface UmamiConfig {
  websiteId: string;
  scriptUrl: string;
  domains?: string;
}

/** Resolves the config from env; null when tracking is off. */
export function umamiConfig(
  env: Record<string, string | undefined> = process.env,
): UmamiConfig | null {
  if (env.NODE_ENV !== "production") return null;
  const websiteId = (env.UMAMI_WEBSITE_ID ?? DEFAULT_UMAMI_WEBSITE_ID).trim();
  if (!websiteId) return null;
  const scriptUrl = env.UMAMI_SCRIPT_URL?.trim() || DEFAULT_UMAMI_SCRIPT_URL;
  const domains = env.UMAMI_DOMAINS?.trim() || undefined;
  return { websiteId, scriptUrl, domains };
}

export function UmamiScript({ nonce }: { nonce?: string }) {
  const config = umamiConfig();
  if (!config) return null;
  return (
    <script
      defer
      src={config.scriptUrl}
      data-website-id={config.websiteId}
      data-domains={config.domains}
      nonce={nonce}
    />
  );
}
