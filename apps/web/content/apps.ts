/**
 * Every live ASafariM app, for the "Apps" section of the home page.
 *
 * `href` is the app's current public address: its own domain where it has
 * one (testora.cloud, not testora.asafarim.com), else its asafarim.com
 * subdomain. These are production URLs on purpose — the section is a public
 * directory, not a cross-app link that should follow NEXT_PUBLIC_*_URL in
 * local development. Admin is left out: it is an internal back office.
 *
 * Each description is a dictionary entry: `web.home.apps.<key>.desc`.
 */
export interface HomeApp {
  key: string;
  name: string;
  href: string;
}

/** Apps served from a domain of their own. */
export const OWN_DOMAIN_APPS: readonly HomeApp[] = [
  { key: "rffm", name: "RFFM", href: "https://rffm.cloud" },
  { key: "testora", name: "Testora", href: "https://testora.cloud" },
  { key: "os", name: "ASafariM OS", href: "https://asafarim.site" },
  {
    key: "knowledge",
    name: "ASafariM Knowledge",
    href: "https://asafarim.dev",
  },
  { key: "devtools", name: "ASafariM DevTools", href: "https://asafarim.be" },
  { key: "breinhap", name: "Breinhap", href: "https://breinhap.com" },
  { key: "igsPharma", name: "IGS-Pharma", href: "https://igs-pharma.be" },
];

/** Apps served from an asafarim.com subdomain. */
export const PLATFORM_APPS: readonly HomeApp[] = [
  { key: "hub", name: "Hub", href: "https://hub.asafarim.com" },
  { key: "vionto", name: "Vionto", href: "https://vionto.asafarim.com" },
  { key: "timelineai", name: "TimelineAI", href: "https://tlai.asafarim.com" },
  { key: "edumatch", name: "EduMatch", href: "https://edumatch.asafarim.com" },
  { key: "tasksai", name: "TasksAI", href: "https://tasks-ai.asafarim.com" },
  {
    key: "resumatch",
    name: "ResuMatch",
    href: "https://resumatch.asafarim.com",
  },
  {
    key: "appbuilder",
    name: "AppBuilder",
    href: "https://appbuilder.asafarim.com",
  },
  { key: "showcase", name: "Showcase", href: "https://showcase.asafarim.com" },
  { key: "labs", name: "Labs", href: "https://labs.asafarim.com" },
];

export const HOME_APPS: readonly HomeApp[] = [
  ...OWN_DOMAIN_APPS,
  ...PLATFORM_APPS,
];

/** "https://rffm.cloud" → "rffm.cloud", the address shown on the card. */
export function appHost(href: string): string {
  return new URL(href).host;
}
