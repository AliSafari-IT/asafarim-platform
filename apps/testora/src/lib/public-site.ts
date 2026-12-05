/**
 * Testora lives on its own domain, testora.cloud: the public pages since #762
 * (phase A), the whole app since #784 (phase B, OIDC sign-in through
 * id.asafarim.site). testora.asafarim.com redirects there (infra/caddy/Caddyfile).
 *
 * On the public pages:
 *   - canonical and OpenGraph URLs point at the public domain;
 *   - links into the app are absolute, to the app's own origin
 *     (NEXT_PUBLIC_TESTORA_URL), so they work the same from either host.
 */
import { getPlatformLinks } from "@asafarim/ui";

const DEFAULT_PUBLIC_SITE_URL = "https://testora.cloud";

/** The env override when it's an absolute http(s) URL; the default otherwise. */
function resolvePublicSiteUrl(value: string | undefined): string {
  if (!value) return DEFAULT_PUBLIC_SITE_URL;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : DEFAULT_PUBLIC_SITE_URL;
  } catch {
    return DEFAULT_PUBLIC_SITE_URL;
  }
}

/** Canonical origin of the public pages; always safe to pass to `new URL()`. */
export const PUBLIC_SITE_URL = resolvePublicSiteUrl(process.env.NEXT_PUBLIC_TESTORA_PUBLIC_URL);

/** Paths the gateway serves on the public domain (keep in sync with the Caddyfile). */
export const PUBLIC_PATHS = ["/", "/about-this-project", "/roadmap"] as const;
export type PublicPath = (typeof PUBLIC_PATHS)[number];

/** An absolute link into the app (`/dashboard` → `https://testora.cloud/dashboard`). */
export function appUrl(path: `/${string}`): string {
  // app-auth mode (QA first): the whole app is on this one origin, so links stay on it (a build-time URL would
  // point QA's pages at production).
  if (process.env.TESTORA_AUTH_MODE?.trim() === "app-auth") return path;
  return `${getPlatformLinks().testora.replace(/\/$/, "")}${path}`;
}

/** Canonical + OpenGraph URL for one public page, resolved against `metadataBase`. */
export function publicPageUrls(path: PublicPath) {
  return { alternates: { canonical: path }, openGraph: { url: path } } as const;
}
