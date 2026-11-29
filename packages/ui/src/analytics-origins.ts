/**
 * Where the Umami tracker loads from and posts to (see ./analytics.tsx). Kept apart, in plain JavaScript syntax, so
 * that a next.config.ts can import it: Next.js loads a config's imports with Node, which can't read the TypeScript in
 * analytics.tsx (Tasks AI's build failed on it).
 */
export const UMAMI_ORIGIN = "https://analytics.asafarim.site";
export const DEFAULT_UMAMI_SCRIPT_URL = `${UMAMI_ORIGIN}/script.js`;
export const UMAMI_SCRIPT_ORIGIN = UMAMI_ORIGIN;
export const UMAMI_COLLECT_ORIGIN = UMAMI_ORIGIN;
