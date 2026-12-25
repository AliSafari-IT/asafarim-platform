/**
 * Every piece on the showcase wall: the apps in this monorepo, the ones that
 * live in their own repository, and the public case studies. To hang a new
 * app, add an entry here, a plate in app/_components/AppPlate.tsx and a
 * `showcase.wall.<slug>` line per locale in lib/wall-dictionaries.ts; the type
 * checker keeps the three in step.
 *
 * Addresses of standalone apps match apps/web/content/apps.ts.
 */
import { getPlatformLinks } from "@asafarim/ui";

const platformLinks = getPlatformLinks();

/**
 * Shared building blocks every project draws on. `dependsOn` below references
 * these ids, which is what makes the architecture diagram and the coverage
 * matrix on /projects real data rather than decoration — add a dependency to
 * a project and both visuals change with it.
 */
export type PlatformElementId =
  | "auth"
  | "db"
  | "ui"
  | "storage"
  | "redis"
  | "worker"
  | "ai"
  | "own-db";

export type PlatformTier = "experience" | "shared" | "data";

export interface PlatformElement {
  id: PlatformElementId;
  name: string;
  package: string;
  tier: PlatformTier;
  blurb: string;
}

export const PLATFORM_ELEMENTS: PlatformElement[] = [
  { id: "ui", name: "Design system", package: "@asafarim/ui", tier: "shared", blurb: "Tokens, moods, and brand components." },
  { id: "auth", name: "Identity", package: "@asafarim/auth", tier: "shared", blurb: "Auth.js config, SSO cookie, RBAC helpers." },
  { id: "ai", name: "AI boundary", package: "@asafarim/appbuilder-ai", tier: "shared", blurb: "Server-only provider boundary." },
  { id: "worker", name: "Job runner", package: "BullMQ worker", tier: "shared", blurb: "Durable background pipelines." },
  { id: "db", name: "Platform database", package: "@asafarim/db", tier: "data", blurb: "Shared Prisma schema on PostgreSQL." },
  { id: "own-db", name: "Isolated database", package: "PostgreSQL per app", tier: "data", blurb: "App-private schema, separate instance." },
  { id: "storage", name: "Object storage", package: "@asafarim/storage", tier: "data", blurb: "S3-compatible media and exports." },
  { id: "redis", name: "Queue / cache", package: "Redis", tier: "data", blurb: "Job queues and rate limiting." },
];

/** The rooms of the gallery, in walking order. */
export const ROOMS = ["ai", "learning", "field", "platform"] as const;
export type RoomId = (typeof ROOMS)[number];

/** Wall order. Exhibit numbers follow from it, so they are never typed by hand. */
const HANGING = {
  ai: ["vionto", "timelineai", "tasks-ai", "resumatch", "appbuilder", "ai-workbench"],
  learning: ["edumatch", "breinhap", "knowledge"],
  field: ["rffm", "igs-pharma", "smart-operations"],
  platform: ["os", "hub", "testora", "devtools", "labs", "ai-eval"],
} as const satisfies Record<RoomId, readonly string[]>;

export type ProjectSlug = (typeof HANGING)[RoomId][number];

export interface ShowcaseProject {
  slug: ProjectSlug;
  room: RoomId;
  title: string;
  /** One sentence for the gallery card; `summary` is the longer write-up. */
  blurb: string;
  summary: string;
  tags: string[];
  /** Same words as the Web tool catalogue: `experiment` = usable, not yet promoted to beta. */
  status: "live" | "beta" | "experiment" | "planned" | "archived";
  glyph: string;
  index: string;
  /**
   * The deployed app, when there is one. Drives the "Open live" action on the
   * gallery — a project without this is simply not deployed yet, and the card
   * offers only its details page.
   */
  externalUrl?: string;
  /** Full stack, shown on the details page (`tags` stays the short card set). */
  stack: string[];
  /** Shared platform elements this project builds on. */
  dependsOn: PlatformElementId[];
  /**
   * Lives in its own repository, outside this monorepo. It has no
   * `dependsOn`, and the architecture views on /projects leave it out.
   */
  standalone?: true;
  /** Two to four concrete things worth knowing, for the details page. */
  highlights: string[];
}

type ProjectEntry = Omit<ShowcaseProject, "room" | "index" | "blurb">;

const ENTRIES: ProjectEntry[] = [
  {
    slug: "tasks-ai",
    title: "TasksAI",
    summary:
      "An AI-native work operating system that turns scattered intent into explainable, outcome-linked execution. Fifteen milestones shipped as a reviewed PR series; the creative & useful copilot epic is underway.",
    tags: ["Next.js", "TypeScript", "AI"],
    status: "beta",
    glyph: "TA",
    externalUrl: platformLinks.tasksai,
    stack: [
      "Next.js",
      "TypeScript",
      "PostgreSQL",
      "Redis",
      "BullMQ",
      "OpenAPI",
    ],
    dependsOn: ["ui", "auth", "ai", "worker", "own-db", "storage", "redis"],
    highlights: [
      "M00–M15 shipped as a reviewed PR series: multi-tenant work graph, versioned REST API with OpenAPI, idempotency and optimistic concurrency.",
      "The fast task experience — subtasks, dependencies, estimates, labels, custom fields, recurrence and templates across Inbox, List, Board, Calendar and Timeline — with no AI required.",
      "Human-approved AI proposals convert briefs and notes into tasks, dependencies, owners, and delivery plans.",
      "Next: the creative & useful copilot epic (#244).",
    ],
  },
  {
    slug: "smart-operations",
    title: "Smart Operations Dashboard",
    summary:
      "Operations KPI dashboard showcase with real-time views and reporting.",
    tags: ["React", "Dashboards"],
    status: "beta",
    glyph: "SO",
    stack: ["React", "TypeScript", "Recharts", "PostgreSQL"],
    dependsOn: ["ui", "auth", "db"],
    highlights: [
      "KPI tiles and trend views composed from the shared design-system primitives.",
      "Reporting queries read the platform schema directly — no separate warehouse.",
    ],
  },
  {
    slug: "testora",
    title: "Testora",
    summary:
      "Live end-to-end test automation: author requirements, suites, fixtures and cases, execute them in a real headless TestCafe browser with streamed progress, and triage failures with screenshots and AI-drafted issues.",
    tags: ["Testing", "Automation", "TestCafe"],
    status: "live",
    glyph: "TS",
    externalUrl: platformLinks.testora,
    stack: ["Next.js", "TypeScript", "TestCafe", "Drizzle", "PostgreSQL"],
    dependsOn: ["ui", "auth", "own-db", "ai"],
    highlights: [
      "Full authoring model — functional requirements, test suites, fixtures, and cases — persisted in Testora's own Drizzle database, isolated from the shared platform schema.",
      "Signed-in users drive real headless TestCafe runs against per-app local or remote targets, with progress streamed over SSE.",
      "Repeat runs per case and a per-fixture flaky flag that adds retries.",
      "Failure screenshots and AI-drafted issue reports; next up: the autonomous quality loop with TasksAI (#269).",
    ],
  },
  {
    slug: "ai-eval",
    title: "AI Evaluation Lab",
    summary:
      "A provider-neutral, fixture-mode AI benchmark: versioned prompts and synthetic datasets scored for correctness, groundedness, format compliance, latency, cost, and safety — reproducibly, with no API keys.",
    tags: ["AI", "Evaluation", "Benchmark"],
    status: "live",
    glyph: "AE",
    externalUrl: `${platformLinks.labs}/experiments/ai-eval-explorer`,
    stack: ["TypeScript", "Zod", "Vitest", "Provider-neutral adapters"],
    dependsOn: ["ui", "ai"],
    highlights: [
      "Versioned prompts and synthetic datasets — no API keys, no employer data.",
      "Scores correctness, groundedness, format compliance, latency, cost, safety.",
      "Models appear as provider-neutral aliases so runs stay comparable.",
      "Latency and cost are representative fixtures, never live measurements.",
    ],
  },
  {
    slug: "edumatch",
    title: "EduMatch",
    summary:
      "An explainable tutor-matching benchmark: synthetic students and tutors, a transparent weighted-factor engine you can adjust live, and fairness/stability checks.",
    tags: ["Tutoring", "Matching", "Explainability"],
    status: "live",
    glyph: "EM",
    externalUrl: platformLinks.edumatch,
    stack: ["Next.js", "TypeScript", "Prisma", "PostgreSQL"],
    dependsOn: ["ui", "auth", "db"],
    highlights: [
      "Synthetic students and tutors — no real people, bookings, or payments.",
      "Transparent weighted-factor engine you can adjust live in the browser.",
      "Fairness and stability checks run against the committed fixtures.",
    ],
  },
  {
    slug: "vionto",
    title: "Vionto Studio",
    summary:
      "A transparent AI media-pipeline benchmark: a schema-validated brief-to-render pipeline with approval-gated retry, seeded stage failures, and cost estimation — no live providers, no real media.",
    tags: ["AI", "Video", "Pipelines"],
    status: "beta",
    glyph: "VS",
    externalUrl: platformLinks.vionto,
    stack: ["Next.js", "BullMQ", "FFmpeg", "Prisma", "S3", "Redis"],
    dependsOn: ["ui", "auth", "db", "storage", "redis", "worker", "ai"],
    highlights: [
      "Schema-validated brief-to-render pipeline with approval-gated retry.",
      "Seeded stage failures make the recovery path observable, not hypothetical.",
      "Render work runs on a durable BullMQ worker, not in the request cycle.",
      "Cost estimation per render, with no live providers and no real media.",
    ],
  },
  {
    slug: "timelineai",
    title: "TimelineAI",
    summary:
      "Turn a list of events into a polished visual timeline: ten layouts over one content model — vertical, zigzag, circular, roadmap, Gantt, calendar board, and more — with live preview, PNG/JPG/PDF export, and a public gallery. No account needed to try it.",
    tags: ["Visualization", "Next.js", "Export"],
    status: "live",
    glyph: "TL",
    externalUrl: platformLinks.timelineai,
    stack: ["Next.js", "TypeScript", "Prisma", "Puppeteer", "Playwright", "Redis"],
    dependsOn: ["ui", "auth", "db", "redis"],
    highlights: [
      "One content model, ten layouts — switching layout never touches event data.",
      "Live editor preview renders through the exact component the public page uses.",
      "PNG / JPG / PDF export via headless Chromium against the same renderer.",
      "Guests can build and submit a timeline without an account; admins moderate.",
    ],
  },
  {
    slug: "resumatch",
    title: "ResuMatch",
    summary:
      "An AI CV-tailoring showcase: paste a job posting URL, and AI rewords and reprioritizes your confirmed profile toward it — never inventing an employer, a date, a degree, or a skill you did not list — then download it as a PDF.",
    tags: ["AI", "CV Tailoring", "Privacy"],
    status: "beta",
    glyph: "RM",
    externalUrl: platformLinks.resumatch,
    stack: ["Next.js", "TypeScript", "Prisma", "PostgreSQL", "Zod", "S3-compatible storage"],
    dependsOn: ["ui", "auth", "own-db", "storage"],
    highlights: [
      "CV-derived profiles are editable, explicitly confirmed, and kept as immutable versions.",
      "AI rewrites are structurally constrained: facts are copied from the profile in code, never taken from model output.",
      "One job URL is fetched per candidate action — no job-board aggregation, no licensing dependency.",
      "The public deployment is a non-commercial portfolio MVP, not a professional career or legal service.",
    ],
  },
  {
    slug: "ai-workbench",
    title: "AI Workbench",
    summary:
      "Three narrow public AI tools — requirements to test plan, notes to action plan, text to cited timeline — where every item shows where it came from, the server removes what the input doesn't support, and a fixture-first eval gate decides when a tool may go live.",
    tags: ["AI", "Evaluation", "Next.js"],
    status: "experiment",
    glyph: "AW",
    externalUrl: `${platformLinks.web}/tools`,
    stack: ["Next.js", "TypeScript", "Zod", "Anthropic API (behind an eval gate)", "Vitest", "Playwright"],
    dependsOn: ["ui", "ai", "db"],
    highlights: [
      "Every item is labelled: quoted from the input, inferred with its assumption, or a suggestion.",
      "Server-side checks remove fake test results, invented owners and deadlines, and false date precision.",
      "A fixture-first eval gate in CI blocks any tool from going live until it passes.",
      "Experimental today: the examples run; live generation stays off until each tool's gate and launch checks pass.",
    ],
  },
  {
    slug: "appbuilder",
    title: "AppBuilder",
    summary:
      "A metadata-driven AI application factory: describe an internal business application, get a versioned specification, refine it conversationally, validate it, and publish an immutable release.",
    tags: ["AI", "Low-code", "Next.js"],
    status: "beta",
    glyph: "AB",
    externalUrl: platformLinks.appbuilder,
    stack: ["Next.js", "TypeScript", "Drizzle", "PostgreSQL", "BullMQ", "Zod", "OpenAI"],
    dependsOn: ["ui", "auth", "ai", "worker", "own-db", "redis"],
    highlights: [
      "Every accepted change becomes one new immutable specification version, with compare, restore and undo.",
      "Generation runs as a durable background job with schema-validated, structured output.",
      "Previews render from an approved component registry, not from generated code.",
    ],
  },
  {
    slug: "hub",
    title: "ASafariM Hub",
    summary:
      "The logged-in heart of the platform: one sign-in for every ASafariM app, a launcher for the apps you can use, and one place for your profile and settings.",
    tags: ["Identity", "SSO", "Next.js"],
    status: "live",
    glyph: "HB",
    externalUrl: platformLinks.hub,
    stack: ["Next.js", "TypeScript", "Auth.js", "Prisma", "PostgreSQL"],
    dependsOn: ["ui", "auth", "db", "storage"],
    highlights: [
      "Sign in with a password, an email code or Google; platform apps send you here and back.",
      "The app launcher shows only what your roles give you access to.",
      "One profile, shared by every app on asafarim.com.",
    ],
  },
  {
    slug: "labs",
    title: "ASafariM Labs",
    summary:
      "The experimental workbench. Showcase explains what has been built; Labs lets you play with what is being explored next.",
    tags: ["Experiments", "Interactive"],
    status: "beta",
    glyph: "LB",
    externalUrl: platformLinks.labs,
    stack: ["Next.js", "TypeScript"],
    dependsOn: ["ui"],
    highlights: [
      "Eight interactive experiments, from timeline layouts to retrieval thresholds and agent routes.",
      "Each one states its own limitations next to the canvas.",
    ],
  },
  {
    slug: "os",
    title: "ASafariM OS",
    summary:
      "The next foundation: a base platform that apps plug into for sign-in, permissions, routing, events, lifecycle and monitoring, instead of building them each time.",
    tags: ["Platform", "Next.js"],
    status: "beta",
    glyph: "OS",
    externalUrl: "https://asafarim.site",
    stack: ["Next.js", "React", "TypeScript"],
    dependsOn: [],
    standalone: true,
    highlights: [
      "Each app describes itself in a manifest: domains, health checks, permissions and launcher tile.",
      "A drift report compares those manifests with what is actually deployed.",
    ],
  },
  {
    slug: "rffm",
    title: "RFFM",
    summary:
      "River Flow & Flood Modelling: a research platform in development. Run and calibrate the WetSpa-based prototype on your own computer and explore the results in the browser.",
    tags: ["Hydrology", "Calibration", "Simulation"],
    status: "beta",
    glyph: "RF",
    externalUrl: "https://rffm.cloud",
    stack: ["Python", "PEST++", "React", "TypeScript"],
    dependsOn: [],
    standalone: true,
    highlights: [
      "Continues the WetSpa river model from my research years as installable software.",
      "Calibrates with built-in search methods or PEST++. Maps, scenarios and flood extents are planned.",
    ],
  },
  {
    slug: "breinhap",
    title: "Breinhap",
    summary:
      "Learning in small bites: a calm, AI-assisted study companion for secondary-school students, Android first.",
    tags: ["Android", "AI", "Education"],
    status: "beta",
    glyph: "BH",
    externalUrl: "https://breinhap.com",
    stack: ["React Native", "Expo", "TypeScript"],
    dependsOn: [],
    standalone: true,
    highlights: [
      "Built for the phone first, with short sessions instead of long ones.",
      "The Android app is in Google Play testing; the website introduces it.",
    ],
  },
  {
    slug: "igs-pharma",
    title: "IGS-Pharma",
    summary:
      "A Belgian online pharmacy with a back office for the pharmacy team and a companion mobile app.",
    tags: ["E-commerce", "Android", "Healthcare"],
    status: "beta",
    glyph: "IG",
    externalUrl: "https://igs-pharma.be",
    stack: ["Next.js", "React Native", "TypeScript"],
    dependsOn: [],
    standalone: true,
    highlights: [
      "One product, three surfaces: the shop, the back office and the mobile app.",
      "The Android app is in Google Play testing.",
    ],
  },
  {
    slug: "knowledge",
    title: "ASafariM Knowledge",
    summary: "A place to write, learn and share technical knowledge, with public reading, search and courses.",
    tags: ["Writing", "Courses", "Next.js"],
    status: "beta",
    glyph: "KN",
    externalUrl: "https://asafarim.dev",
    stack: ["Next.js", "React"],
    dependsOn: [],
    standalone: true,
    highlights: [
      "Articles are open to read and search without an account.",
      "Courses, assessments and a writing studio sit beside the articles.",
    ],
  },
  {
    slug: "devtools",
    title: "ASafariM DevTools",
    summary: "Live demos, documentation and install instructions for every @asafarim npm package.",
    tags: ["npm", "Docs", "Open source"],
    status: "live",
    glyph: "DT",
    externalUrl: platformLinks.devtools,
    stack: [],
    dependsOn: [],
    standalone: true,
    highlights: [
      "Try a package in the browser before you install it.",
      "Its own deployment on its own domain, separate from asafarim.com.",
    ],
  },
];

const ROOM_OF = new Map<ProjectSlug, RoomId>(
  ROOMS.flatMap((room) => HANGING[room].map((slug) => [slug, room] as const))
);
const ORDER = [...ROOM_OF.keys()];

/** All pieces, in wall order. A slug in HANGING without an entry fails the build. */
export const projects: ShowcaseProject[] = ORDER.map((slug, position) => {
  const entry = ENTRIES.find((candidate) => candidate.slug === slug);
  if (!entry) throw new Error(`projects/data.ts: "${slug}" is hung but has no entry`);
  return {
    ...entry,
    room: ROOM_OF.get(slug)!,
    index: String(position + 1).padStart(2, "0"),
    blurb: entry.summary,
  };
});

/** "https://rffm.cloud" → "rffm.cloud"; keeps a one-segment path like "/tools", drops longer ones. */
export function liveAddress(url: string): string {
  const { host, pathname } = new URL(url);
  return /^\/[^/]+$/.test(pathname) ? `${host}${pathname}` : host;
}

export function getProject(slug: string): ShowcaseProject | undefined {
  return projects.find((project) => project.slug === slug);
}

function translateProject(t: (key: string) => string, project: ShowcaseProject): ShowcaseProject {
  const titleKey = `showcase.projects.${project.slug}.title`;
  const summaryKey = `showcase.projects.${project.slug}.summary`;
  const title = t(titleKey);
  const summary = t(summaryKey);
  const blurbKey = `showcase.wall.${project.slug}`;
  const blurb = t(blurbKey);

  return {
    ...project,
    title: title === titleKey ? project.title : title,
    summary: summary === summaryKey ? project.summary : summary,
    blurb: blurb === blurbKey ? project.blurb : blurb,
  };
}

export function getProjects(t: (key: string) => string): ShowcaseProject[] {
  return projects.map((project) => translateProject(t, project));
}
