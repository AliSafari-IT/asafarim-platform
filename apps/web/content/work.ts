/**
 * The Work page: what the studio does (services) joined with the work that
 * proves it (projects). Each capability names its proof — live apps by
 * their home-page key, so the address stays in one place (content/apps.ts),
 * or described work where there is nothing public to link to.
 */
import type { CapabilityGlyphKind } from "../app/_studio/illustrations";
import { HOME_APPS, type HomeApp } from "./apps";
import { services } from "./services";

export interface Proof {
  name: string;
  href?: string;
}

export interface Capability {
  id: string;
  title: string;
  body: string;
  stack: string;
  glyph: CapabilityGlyphKind;
  proofs: Proof[];
}

const PLATFORM_REPO = "https://github.com/AliSafari-IT/asafarim-platform";

function app(key: string): Proof {
  const found: HomeApp | undefined = HOME_APPS.find((a) => a.key === key);
  if (!found) throw new Error(`content/work.ts: no home app "${key}"`);
  return { name: found.name, href: found.href };
}

function service(title: string) {
  const found = services.find((s) => s.title === title);
  if (!found) throw new Error(`content/work.ts: no service "${title}"`);
  return { title: found.title, body: found.body, stack: found.note };
}

export const capabilities: Capability[] = [
  {
    id: "web",
    ...service("Full-stack web applications"),
    glyph: "web",
    proofs: [app("vionto"), app("edumatch"), app("timelineai")],
  },
  {
    id: "platform",
    ...service("APIs & platform architecture"),
    glyph: "platform",
    proofs: [app("hub"), app("os"), { name: "ASafariM Platform", href: PLATFORM_REPO }],
  },
  {
    id: "ai",
    ...service("AI-assisted product tools"),
    glyph: "ai",
    proofs: [app("resumatch"), app("tasksai"), app("appbuilder")],
  },
  {
    id: "testing",
    ...service("Test automation"),
    glyph: "testing",
    proofs: [app("testora")],
  },
  {
    id: "science",
    ...service("Scientific & data software"),
    glyph: "science",
    proofs: [app("rffm")],
  },
  {
    id: "dashboard",
    ...service("Dashboards & internal tools"),
    glyph: "dashboard",
    proofs: [app("appbuilder")],
  },
  {
    id: "deploy",
    ...service("Deployment & operations"),
    glyph: "deploy",
    proofs: [{ name: "One VPS, one Caddy edge, every domain on this page", href: PLATFORM_REPO }],
  },
  {
    id: "rescue",
    ...service("Code rescue & refactoring"),
    glyph: "rescue",
    proofs: [{ name: "Seven ResuMatch AI modules moved to one shared runtime", href: `${PLATFORM_REPO}/pull/861` }],
  },
];

/** How an engagement runs, from first call to software that stays up. */
export const process = [
  {
    step: "Idea",
    title: "Scope what ships",
    body: "We cut the idea down to a first version that solves the real problem — a small, honest scope you can see working early.",
  },
  {
    step: "Build",
    title: "One owner, whole stack",
    body: "Data model, API, interface and tests are built by the same hands, so nothing is lost between hand-offs.",
  },
  {
    step: "Ship",
    title: "Deployed, not zipped",
    body: "Every engagement ends on real infrastructure — containers, TLS, CI — with the deployment written down.",
  },
  {
    step: "Run",
    title: "Still up next quarter",
    body: "Monitoring, end-to-end tests and calm operations keep it running after launch; improvements happen in the open.",
  },
] as const;
