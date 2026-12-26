import { PLATFORM_APPS } from "@asafarim/auth/apps";
import { ECOSYSTEM_APPS, getPlatformLinks } from "@asafarim/ui";

/**
 * The apps the control station watches: every active platform app from the registry, plus the products with their own
 * domain. What differs per app is in EXTRAS; a new platform app shows up without an entry there, with a check of its
 * home page.
 */
export interface StationApp {
  key: string;
  name: string;
  glyph: string;
  url: string;
  /** Public address that tells whether it runs. Without one, its home page has to answer. */
  healthPath: string;
  /** Its own admin area, when it has one. */
  adminPath?: string;
  /** The variable that holds the key of its summary endpoint (@asafarim/admin-summary). None: not built yet. */
  summaryKeyVar?: string;
  /** Its name in the AI cost sources (lib/server/ai-cost-reconciliation), when it isn't its key. */
  costKey: string;
}

type Extras = Partial<
  Pick<StationApp, "healthPath" | "adminPath" | "summaryKeyVar" | "costKey">
>;

const EXTRAS: Record<string, Extras> = {
  web: { healthPath: "/api/status" },
  hub: { healthPath: "/api/status" },
  showcase: { healthPath: "/api/status" },
  admin: { healthPath: "/api/status" },
  labs: { healthPath: "/api/status" },
  vionto: { healthPath: "/api/status" },
  testora: { healthPath: "/api/status", adminPath: "/settings/access" },
  appbuilder: { healthPath: "/api/status" },
  edumatch: { healthPath: "/api/status", adminPath: "/admin" },
  timelineai: { healthPath: "/api/status", adminPath: "/admin" },
  resumatch: {
    healthPath: "/api/health",
    adminPath: "/admin/emails",
    summaryKeyVar: "RESUMATCH_ADMIN_SUMMARY_KEY",
  },
  tasksai: { healthPath: "/api/health", costKey: "tasks-ai" },
  rffm: { healthPath: "/api/health", summaryKeyVar: "RFFM_ADMIN_SUMMARY_KEY" },
};

/** Android apps have only a landing page here, so there is nothing to watch yet. */
const WATCHED_KINDS = new Set(["web", "research"]);

export function stationApps(): StationApp[] {
  const links: Partial<Record<string, string>> = { ...getPlatformLinks() };
  const known = [
    ...PLATFORM_APPS.filter((app) => app.status === "active").map((app) => ({
      ...app,
      url: links[app.key],
    })),
    ...ECOSYSTEM_APPS.filter((app) => WATCHED_KINDS.has(app.kind)).map(
      (app) => ({ ...app, url: app.href })
    ),
  ];
  return known.flatMap(({ key, name, glyph, url }) =>
    url
      ? [
          {
            key,
            name,
            glyph,
            url,
            healthPath: "/",
            costKey: key,
            ...EXTRAS[key],
          },
        ]
      : []
  );
}
