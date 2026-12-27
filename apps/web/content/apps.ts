/**
 * Every live ASafariM app, for the "Apps" section of /studio and the app dock.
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
  /**
   * The app's own logo, a copy in public/app-icons. Apps in this repository: their public icon
   * (lib/dock.test.ts fails when a copy is out of date). RFFM: the logo in its header. The Android
   * apps: their launcher icon. The others: the icon of their website.
   */
  icon: string;
  /** An Android app; `href` is its website. The dock lists it under Android apps. */
  android?: true;
}

/** Apps served from a domain of their own. */
export const OWN_DOMAIN_APPS: readonly HomeApp[] = [
  { key: "rffm", name: "RFFM", href: "https://rffm.cloud", icon: "/app-icons/rffm.svg" },
  { key: "testora", name: "Testora", href: "https://testora.cloud", icon: "/app-icons/testora.svg" },
  { key: "os", name: "ASafariM OS", href: "https://asafarim.site", icon: "/app-icons/os.svg" },
  { key: "knowledge", name: "ASafariM Knowledge", href: "https://asafarim.dev", icon: "/app-icons/knowledge.svg" },
  { key: "devtools", name: "ASafariM DevTools", href: "https://asafarim.be", icon: "/app-icons/devtools.svg" },
  { key: "breinhap", name: "Breinhap", href: "https://breinhap.com", icon: "/app-icons/breinhap.webp", android: true },
  { key: "igsPharma", name: "IGS-Pharma", href: "https://igs-pharma.be", icon: "/app-icons/igsPharma.webp", android: true },
];

/** Apps served from an asafarim.com subdomain. */
export const PLATFORM_APPS: readonly HomeApp[] = [
  { key: "hub", name: "Hub", href: "https://hub.asafarim.com", icon: "/app-icons/hub.svg" },
  { key: "vionto", name: "Vionto", href: "https://vionto.asafarim.com", icon: "/app-icons/vionto.svg" },
  { key: "timelineai", name: "TimelineAI", href: "https://tlai.asafarim.com", icon: "/app-icons/timelineai.svg" },
  { key: "edumatch", name: "EduMatch", href: "https://edumatch.asafarim.com", icon: "/app-icons/edumatch.svg" },
  { key: "tasksai", name: "TasksAI", href: "https://tasks-ai.asafarim.com", icon: "/app-icons/tasksai.svg" },
  { key: "resumatch", name: "ResuMatch", href: "https://resumatch.asafarim.com", icon: "/app-icons/resumatch.svg" },
  { key: "appbuilder", name: "AppBuilder", href: "https://appbuilder.asafarim.com", icon: "/app-icons/appbuilder.svg" },
  { key: "showcase", name: "Showcase", href: "https://showcase.asafarim.com", icon: "/app-icons/showcase.svg" },
  { key: "labs", name: "Labs", href: "https://labs.asafarim.com", icon: "/app-icons/labs.svg" },
];

export const HOME_APPS: readonly HomeApp[] = [
  ...OWN_DOMAIN_APPS,
  ...PLATFORM_APPS,
];

/** "https://rffm.cloud" → "rffm.cloud", the address shown on the card. */
export function appHost(href: string): string {
  return new URL(href).host;
}
