/**
 * Page-view analytics for every ASafariM app, on our own Umami at
 * https://analytics.asafarim.site (asafarim-os core/analytics/README.md).
 * Each app counts into its own Umami website, with the fixed id listed in
 * asafarim-os deploy/analytics/websites.json (UMAMI_WEBSITES below must match
 * it), so the dashboard and the OS Admin console's Analytics page show every
 * app on its own.
 *
 * Server-safe on purpose (no "use client"), like ThemeScript: render it in the
 * root layout's <head> so the tag exists only in the SSR HTML.
 *
 * Configuration (read at request time on the server, so no rebuild needed):
 * - UMAMI_WEBSITE_ID  — overrides the app's website id. Set it to an empty
 *   string to turn tracking off for an app.
 * - UMAMI_SCRIPT_URL  — the tracker script. Defaults to analytics.asafarim.site.
 * - UMAMI_DOMAINS     — comma-separated hostnames the tracker counts on
 *   (Umami's data-domains). Defaults to the app's own domain, so local,
 *   preview and CI runs of a production build send nothing.
 *
 * Only rendered in production builds, so `next dev` never sends page views.
 *
 * CSP: an app with its own Content-Security-Policy must allow
 * UMAMI_SCRIPT_ORIGIN in script-src (or pass `nonce` under strict-dynamic)
 * and UMAMI_COLLECT_ORIGIN in connect-src. Both are analytics.asafarim.site:
 * the tracker posts to the host it was loaded from.
 */

export const UMAMI_ORIGIN = "https://analytics.asafarim.site";
export const DEFAULT_UMAMI_SCRIPT_URL = `${UMAMI_ORIGIN}/script.js`;
export const UMAMI_SCRIPT_ORIGIN = UMAMI_ORIGIN;
export const UMAMI_COLLECT_ORIGIN = UMAMI_ORIGIN;

/** Every platform app's Umami website: its fixed id and the domain it counts on. */
export const UMAMI_WEBSITES = {
  web: { id: "952bdcd3-c288-4a6a-bc1d-506cca34848c", domain: "asafarim.com" },
  hub: { id: "05969ee7-dae3-462c-86b0-b8abe1cc9471", domain: "hub.asafarim.com" },
  showcase: { id: "1c958ee1-74d5-411f-91c2-453de6e4302b", domain: "showcase.asafarim.com" },
  admin: { id: "61402a29-ef92-4414-9b43-0472237a1d4d", domain: "admin.asafarim.com" },
  vionto: { id: "522d9643-858e-4761-a052-39323462003e", domain: "vionto.asafarim.com" },
  testora: { id: "84fa1b4e-61a8-4fbe-b882-a46a1baa22bb", domain: "testora.asafarim.com" },
  appbuilder: { id: "b7dfce7f-59f4-4955-8880-3afb03ce4d87", domain: "appbuilder.asafarim.com" },
  edumatch: { id: "f022c519-0c3d-442c-9ab3-34ae90b46b48", domain: "edumatch.asafarim.com" },
  timelineai: { id: "f1cfe6cc-db77-44b8-bb22-51e97c5a8c42", domain: "tlai.asafarim.com" },
  labs: { id: "62ee032d-5dc5-4788-bb37-8086a2cec62b", domain: "labs.asafarim.com" },
  resumatch: { id: "3b6a72fd-37a0-44fe-8a25-8b15e2bc6dcd", domain: "resumatch.asafarim.com" },
  "tasks-ai": { id: "01b9cd61-648a-4bba-b3a9-e23482f3238e", domain: "tasks-ai.asafarim.com" },
} as const;

export type UmamiApp = keyof typeof UMAMI_WEBSITES;

export interface UmamiConfig {
  websiteId: string;
  scriptUrl: string;
  domains?: string;
}

/** Resolves the config from env and the app; null when tracking is off. */
export function umamiConfig(
  app: UmamiApp,
  env: Record<string, string | undefined> = process.env,
): UmamiConfig | null {
  if (env.NODE_ENV !== "production") return null;
  const site = UMAMI_WEBSITES[app];
  const websiteId = (env.UMAMI_WEBSITE_ID ?? site?.id ?? "").trim();
  if (!websiteId) return null;
  const scriptUrl = env.UMAMI_SCRIPT_URL?.trim() || DEFAULT_UMAMI_SCRIPT_URL;
  const domains = env.UMAMI_DOMAINS?.trim() || site?.domain;
  return { websiteId, scriptUrl, domains };
}

export function UmamiScript({ app, nonce }: { app: UmamiApp; nonce?: string }) {
  const config = umamiConfig(app);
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
