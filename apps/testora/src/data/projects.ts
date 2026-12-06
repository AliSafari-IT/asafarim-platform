// Project (app) registry — testora can hold the test catalogs of several apps
// at once. Every functional requirement carries a `projectId`; the Run page and
// the Cases/Fixtures/Suites lists filter the whole catalog by the active
// project, and selecting a project pre-fills the Target environment (URLs +
// branding) from its defaults. This is what makes "point at a different domain"
// run that domain's OWN tests instead of another app's.
//
// Add a new app by appending an entry here and tagging its requirements with the
// matching `projectId` (see how the seed bundles set it).

/**
 * A named deployment the Run page can point at. Testora tests only deployed sites:
 * each app's Production (read-only smoke) and, where one exists, its QA copy
 * (data-changing fixtures allowed). There are no Local targets. These are the
 * built-in targets seeded into the `target_environments` table per app; users can
 * add more from the Run page (those live only in the DB, not here).
 */
export interface TargetDef {
  /** Stable slug — combined with the project id to form the seeded row id. */
  slug: string;
  /** Label shown in the Target environment dropdown. */
  name: string;
  baseUrl: string;
  apiUrl: string;
  /** The Hub this deployment signs in through (null/omitted = no Hub SSO). */
  hubUrl?: string | null;
  /**
   * Data-changing (`destructive`) fixtures may run here even though it is a
   * web deployment. Only for an isolated test environment, never production.
   */
  allowsMutations?: boolean;
}

export interface ProjectDef {
  /** Stable slug stored on each functional requirement's `projectId`. */
  id: string;
  /** Human label shown in the App selector. */
  name: string;
  /** Default site origin pre-filled into the Target environment. */
  baseUrl: string;
  /** Default API base pre-filled into the Target environment. */
  apiUrl: string;
  /** Optional default branding for exported reports. */
  brand?: { productName?: string; companyName?: string };
  /**
   * Built-in target environments seeded for this app. When omitted, a single
   * production target is derived from `baseUrl`/`apiUrl` at seed time.
   */
  targets?: TargetDef[];
}

// TimelineAI's production origin is env-driven so no real product domain is baked
// into source, falling back to the configured default.
const TIMELINEAI_REMOTE_BASE =
  process.env.NEXT_PUBLIC_ASAFARIM_TIMELINEAI_URL || "https://tlai.asafarim.com";

// The Hub a production target signs in through (#700).
export const REMOTE_HUB_URL = process.env.NEXT_PUBLIC_ASAFARIM_HUB_URL || "https://hub.asafarim.com";

/** The label every app's production target carries: it only ever gets read-only fixtures. */
export const PRODUCTION_TARGET_NAME = "Production (read-only)";

// ASafariM apps — the maintainer's own sites, each on its own subdomain, so
// each is its own project with its own default URL. Selecting the app pre-fills
// the right origin (a single shared default would point edumatch runs at the
// portal and vice-versa).
const ASAFARIM_EDUMATCH: ProjectDef = {
  id: "asafarim-edumatch",
  name: "ASafariM · EduMatch",
  baseUrl: process.env.NEXT_PUBLIC_ASAFARIM_EDUMATCH_URL || "https://edumatch.asafarim.com",
  apiUrl: process.env.NEXT_PUBLIC_ASAFARIM_EDUMATCH_URL || "https://edumatch.asafarim.com",
  brand: { productName: "EduMatch", companyName: "ASafariM Digital" },
};

const ASAFARIM_VIONTO: ProjectDef = {
  id: "asafarim-vionto",
  name: "ASafariM · Vionto",
  baseUrl: process.env.NEXT_PUBLIC_ASAFARIM_VIONTO_URL || "https://vionto.asafarim.com",
  apiUrl: process.env.NEXT_PUBLIC_ASAFARIM_VIONTO_URL || "https://vionto.asafarim.com",
  brand: { productName: "Vionto", companyName: "ASafariM Digital" },
};

// ASafariM TimelineAI — AI-assisted timeline builder, on its own subdomain and
// signing in via Hub SSO (see docs/architecture.md). Production only, read-only
// smoke; it has no QA copy yet.
const ASAFARIM_TIMELINEAI: ProjectDef = {
  id: "asafarim-timelineai",
  name: "ASafariM · TimelineAI",
  baseUrl: TIMELINEAI_REMOTE_BASE,
  apiUrl: TIMELINEAI_REMOTE_BASE,
  brand: { productName: "TimelineAI", companyName: "ASafariM Digital" },
  targets: [
    // The slug stays "remote" so the target's id, secrets and run history are kept.
    { slug: "remote", name: PRODUCTION_TARGET_NAME, baseUrl: TIMELINEAI_REMOTE_BASE, apiUrl: TIMELINEAI_REMOTE_BASE, hubUrl: REMOTE_HUB_URL },
  ],
};

// ASafariM TasksAI (#742) — AI-assisted task workspace, signing in via Hub SSO.
// Read when this module loads: at `db:seed` / "Update tests" time on the server
// (and inlined at build time where a client bundle imports this file).
//   NEXT_PUBLIC_ASAFARIM_TASKSAI_URL         Production app origin (default https://tasks-ai.asafarim.com)
//   NEXT_PUBLIC_ASAFARIM_TASKSAI_TEST_URL    QA app origin — no default
//   NEXT_PUBLIC_ASAFARIM_TASKSAI_TEST_HUB_URL  …and the Hub it signs in through — no default
// The QA target (the only one mutation fixtures may use) is seeded only when
// both TEST variables are set: TasksAI has no QA deployment yet, there is no
// hostname to guess, and it must never fall back to production.
const TASKSAI_REMOTE_BASE = process.env.NEXT_PUBLIC_ASAFARIM_TASKSAI_URL || "https://tasks-ai.asafarim.com";
const TASKSAI_TEST_BASE = process.env.NEXT_PUBLIC_ASAFARIM_TASKSAI_TEST_URL || "";
const TASKSAI_TEST_HUB = process.env.NEXT_PUBLIC_ASAFARIM_TASKSAI_TEST_HUB_URL || "";

export const TASKSAI_PROJECT_ID = "asafarim-tasks-ai";

const ASAFARIM_TASKSAI: ProjectDef = {
  id: TASKSAI_PROJECT_ID,
  name: "ASafariM · TasksAI",
  baseUrl: TASKSAI_REMOTE_BASE,
  apiUrl: TASKSAI_REMOTE_BASE,
  brand: { productName: "TasksAI", companyName: "ASafariM Digital" },
  targets: [
    // Read-only smoke against production: never a mutation target. The slugs stay
    // "remote-smoke" / "remote-test" so the targets' ids and secrets are kept.
    { slug: "remote-smoke", name: PRODUCTION_TARGET_NAME, baseUrl: TASKSAI_REMOTE_BASE, apiUrl: TASKSAI_REMOTE_BASE, hubUrl: REMOTE_HUB_URL },
    ...(TASKSAI_TEST_BASE && TASKSAI_TEST_HUB
      ? [
          {
            slug: "remote-test",
            name: "QA",
            baseUrl: TASKSAI_TEST_BASE,
            apiUrl: TASKSAI_TEST_BASE,
            hubUrl: TASKSAI_TEST_HUB,
            allowsMutations: true,
          },
        ]
      : []),
  ],
};

// ASafariM Knowledge (asafarim-os, asafarim.dev): the first app tested the QA way. QA (qa.asafarim.dev) is a copy of
// production with its own database and its own sign-in (asafarim-os deploy/compose.qa.yml), so it is the only target
// where data-changing fixtures may run; production gets read-only smoke. Both sign in on their own origin with
// @asafarim/app-auth (asafarim-os #481, #485), so neither has an identity (Hub) URL. learn.asafarim.site only
// redirects to asafarim.dev now; learn.qa and id.qa are retired (asafarim-os #472).
export const KNOWLEDGE_PROJECT_ID = "asafarim-knowledge";
const KNOWLEDGE_PROD_BASE = "https://asafarim.dev";
const KNOWLEDGE_QA_BASE = "https://qa.asafarim.dev";

const ASAFARIM_KNOWLEDGE: ProjectDef = {
  id: KNOWLEDGE_PROJECT_ID,
  name: "ASafariM · Knowledge",
  baseUrl: KNOWLEDGE_PROD_BASE,
  apiUrl: KNOWLEDGE_PROD_BASE,
  brand: { productName: "Knowledge", companyName: "ASafariM Digital" },
  targets: [
    { slug: "qa", name: "QA", baseUrl: KNOWLEDGE_QA_BASE, apiUrl: KNOWLEDGE_QA_BASE, hubUrl: null, allowsMutations: true },
    { slug: "production", name: "Production (read-only)", baseUrl: KNOWLEDGE_PROD_BASE, apiUrl: KNOWLEDGE_PROD_BASE, hubUrl: null },
  ],
};

export const PROJECTS: ProjectDef[] = [
  ASAFARIM_TIMELINEAI,
  ASAFARIM_EDUMATCH,
  ASAFARIM_VIONTO,
  ASAFARIM_TASKSAI,
  ASAFARIM_KNOWLEDGE,
];

/** The app new catalog entries (and untagged seed bundles) belong to by default. */
export const DEFAULT_PROJECT_ID = ASAFARIM_TIMELINEAI.id;

export function getProject(id: string | null | undefined): ProjectDef | undefined {
  return PROJECTS.find((p) => p.id === id);
}

/**
 * The built-in target environments to seed for a project. Uses the project's
 * explicit `targets` when defined, otherwise derives a single production target from its
 * default URLs so every app has at least one selectable target.
 */
export function projectSeedTargets(project: ProjectDef): TargetDef[] {
  if (project.targets?.length) return project.targets;
  // Every seeded ASafariM app signs in through Hub.
  return [
    { slug: "remote", name: PRODUCTION_TARGET_NAME, baseUrl: project.baseUrl, apiUrl: project.apiUrl, hubUrl: REMOTE_HUB_URL },
  ];
}
