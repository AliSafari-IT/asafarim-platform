/**
 * The six case studies on /work and /work/[slug].
 *
 * Facts come from the CV, this repository and the projects' own public sites
 * (checked December 2026). Say what works today; mark the rest as planned.
 * For employer-owned products, describe only Ali's own contribution and
 * nothing internal: no source, architecture, customers or roadmap. Their
 * screenshots show the public home page only.
 */
import type { StaticImageData } from "next/image";
import { HOME_APPS } from "./apps";
import devtoolsShot from "./shots/asafarim-devtools.webp";
import osShot from "./shots/asafarim-os.webp";
import igsPharmaShot from "./shots/igs-pharma.webp";
import immostoryShot from "./shots/immostory.webp";
import rffmCalibration from "./shots/rffm-calibration.webp";
import rffmExplorer from "./shots/rffm-explorer.webp";
import testoraAbout from "./shots/testora-about.webp";
import testoraShot from "./shots/testora.webp";

export type Ownership = "independent" | "employer";

/** How far a project is. Labels: `web.portfolio.stage.*`. */
export type Stage = "production" | "beta" | "experimental";

export interface Screenshot {
  src: StaticImageData;
  alt: string;
  caption: string;
}

export interface CaseStudy {
  slug: string;
  name: string;
  /** Dictionary key of the one-line description, shared with the app directory. */
  descKey: string;
  ownership: Ownership;
  /** Who owns it, shown next to the name. */
  owner: string;
  stage: Stage;
  /** What the stage means for this project, in a few words. */
  status: string;
  /** Shown on the home page; the first one is the flagship. */
  featured: boolean;
  /** Real screenshots of the public site. */
  screenshots: Screenshot[];
  /** The capability it demonstrates. */
  demonstrates: string;
  overview: string;
  problem: string;
  role: string[];
  /** Left out for employer products. */
  architecture?: string[];
  /** Technical decisions and the reason for each. */
  decisions?: { choice: string; reason: string }[];
  challenges: string[];
  outcomes: string[];
  technologies: string[];
  href: string;
  repository?: string;
}

const live = (key: string): string => {
  const app = HOME_APPS.find((a) => a.key === key);
  if (!app) throw new Error(`content/case-studies.ts: no app "${key}"`);
  return app.href;
};

const PLATFORM_REPO = "https://github.com/AliSafari-IT/asafarim-platform";

export const caseStudies: CaseStudy[] = [
  {
    slug: "rffm",
    name: "RFFM",
    descKey: "web.home.apps.rffm.desc",
    ownership: "independent",
    owner: "Independent project",
    stage: "beta",
    status: "In development; a WetSpa-based prototype runs today",
    featured: true,
    screenshots: [
      {
        src: rffmExplorer,
        alt: "RFFM results explorer: rainfall bars above two simulated discharge curves, fully distributed and semi-distributed, over one year.",
        caption: "The results explorer on rffm.cloud with its sample run, a synthetic catchment.",
      },
      {
        src: rffmCalibration,
        alt: "RFFM calibration page: an objective surface with search paths, simulated against observed discharge, and residual plots.",
        caption: "The calibration page. It explains the method with a small example computed in the browser.",
      },
    ],
    demonstrates: "Research software engineering",
    overview:
      "River Flow & Flood Modelling is a web platform around the WetSpa hydrological model, the model I worked on during my doctorate and at the Flanders Environment Agency.",
    problem: "Setting up and calibrating a distributed hydrological model takes files, scripts and experience. RFFM aims to guide a study from raw catchment data to a calibrated model, while the data stays on the researcher's own computer.",
    role: [
      "Design and development of the platform, from the hydrological method to the interface.",
      "Connecting the modelling and calibration workflow to web-based tools and visualisation.",
      "The user guide and the explanation of the method.",
    ],
    architecture: [
      "The model is a Python package that runs on the user's own computer.",
      "A small runner program links that computer to the website, where runs are chosen, started and followed.",
      "A results explorer reads a results file inside the browser, without uploading it.",
    ],
    decisions: [
      {
        choice: "Run the model on the user's computer, not on the server.",
        reason: "Maps and measured series are often confidential. They never have to leave the machine.",
      },
      {
        choice: "Let the runner contact the website, never the other way round.",
        reason: "The researcher's computer doesn't have to be open to the internet.",
      },
      {
        choice: "Calibrate the fast semi-distributed model first, then the fully distributed one within narrower bounds.",
        reason: "A full search with every grid cell takes far more computing time.",
      },
      {
        choice: "Offer PEST++ next to built-in search methods.",
        reason: "Methods can be compared at the same number of model runs.",
      },
    ],
    challenges: [
      "Discharge errors grow with the flow and follow each other in time, which breaks ordinary least squares. RFFM can apply the residual transformation from my 2015 paper.",
      "A local search can stop in the wrong place, so calibration starts from several points.",
    ],
    outcomes: [
      "The prototype can be installed, run on a practice basin and calibrated, with a public step-by-step guide.",
      "Anyone can open the results explorer without an account.",
      "Still planned: maps and scenarios on the website, water levels and flooded areas.",
    ],
    technologies: ["Python", "PEST++", "pyEMU", "React", "TypeScript", "WetSpa"],
    href: live("rffm"),
  },
  {
    slug: "testora",
    name: "Testora",
    descKey: "web.home.apps.testora.desc",
    ownership: "independent",
    owner: "Independent project",
    stage: "production",
    status: "Runs in production as an internal-grade tool; not a commercial service",
    featured: true,
    screenshots: [
      {
        src: testoraShot,
        alt: "Testora home page with an example test board that lists pass counts for four applications.",
        caption: "The public home page of testora.cloud. The test board on it is an illustration.",
      },
      {
        src: testoraAbout,
        alt: "Testora project page that lists what works, what is demonstration data and what it demonstrates technically.",
        caption: "Testora states what is real and what is demonstration data.",
      },
    ],
    demonstrates: "Software quality & test automation",
    overview:
      "Testora is an end-to-end test automation platform. Requirements, suites, fixtures and cases are written in the app, run in a real headless browser, and reported as they happen.",
    problem:
      "End-to-end tests tend to live in one developer's repository, far from the requirement they check. Testora keeps requirement, test, run and failure in one system that testers can use too.",
    role: [
      "Product design, data model, web application, test runner and deployment.",
      "Writing and maintaining the suites it runs against the other ASafariM applications.",
    ],
    architecture: [
      "A Next.js application with its own PostgreSQL database through Drizzle, isolated from the shared platform schema.",
      "A test engine that generates and executes TestCafe runs against local or remote targets.",
      "Run progress streamed to the browser with server-sent events.",
      "Its own sign-in, with roles granted inside Testora and never taken from an external claim.",
    ],
    decisions: [
      {
        choice: "Give Testora its own database and its own sign-in.",
        reason: "It tests the other applications, so it should not share their schema or depend on their accounts.",
      },
      {
        choice: "Run data-changing tests only against QA copies.",
        reason: "No test data ends up in a production database; production targets get read-only checks.",
      },
      {
        choice: "Stream progress with server-sent events.",
        reason: "A tester sees each result as it arrives during a long run.",
      },
      {
        choice: "Keep failure evidence in object storage with a retention period.",
        reason: "Page snapshots and screenshots are too large to keep in the results table.",
      },
    ],
    challenges: [
      "Flaky tests: they are detected from repeated runs and can be quarantined, so they don't block a release while someone investigates.",
      "Making failures useful: a screenshot, a step timeline and an AI-drafted issue that a person reviews.",
    ],
    outcomes: [
      "Runs end-to-end suites against live ASafariM applications.",
      "Turns a failed test into a GitHub issue, after checking for an existing one.",
    ],
    technologies: ["Next.js", "TypeScript", "TestCafe", "Drizzle", "PostgreSQL", "Docker"],
    href: live("testora"),
    repository: `${PLATFORM_REPO}/tree/main/apps/testora`,
  },
  {
    slug: "asafarim-os",
    name: "ASafariM OS",
    descKey: "web.home.apps.os.desc",
    ownership: "independent",
    owner: "Independent project",
    stage: "beta",
    status: "In development; several parts are live",
    featured: true,
    screenshots: [
      {
        src: osShot,
        alt: "ASafariM OS home page: a base platform for sign-in, permissions, routing, events, lifecycle and monitoring.",
        caption: "The public home page of asafarim.site, which also lists what has shipped so far.",
      },
    ],
    demonstrates: "Platform architecture & identity",
    overview:
      "ASafariM OS is a base platform that applications plug into for sign-in, permissions, routing, events, lifecycle and monitoring.",
    problem:
      "Each new application needs the same foundations. Building them every time is slow, and the copies drift apart. ASafariM OS provides them once.",
    role: [
      "Architecture, implementation and operation.",
      "The app contract, the software development kit and the built-in apps.",
    ],
    architecture: [
      "Each app describes itself in a manifest, which a validator checks.",
      "A central identity service signs people in with OpenID Connect, by email code, passkey or Google.",
      "A core service keeps the registry of apps, the permission catalogue and each app's lifecycle.",
      "Apps exchange events over NATS JetStream.",
    ],
    decisions: [
      {
        choice: "Describe every app in a manifest.",
        reason: "The platform can install, check and remove an app without knowing its code.",
      },
      {
        choice: "Install external apps from their container image.",
        reason: "An app can live in its own repository; its manifest travels with the image.",
      },
      {
        choice: "Write events to an outbox before publishing them.",
        reason: "An event isn't lost when the bus is unavailable at that moment.",
      },
      {
        choice: "Trace requests with OpenTelemetry, with route patterns and operation names only.",
        reason: "Problems can be followed across apps without collecting personal data.",
      },
    ],
    challenges: [
      "Keeping the manifest honest: each pull request gets a check that compares it with the app's code.",
      "Removing an app safely: its database is backed up first and dropped only after a retention period.",
    ],
    outcomes: [
      "Identity, a documentation reader, a workflow tool and an admin console run on it.",
      "Built separately from the asafarim.com platform, which keeps running as it is.",
    ],
    technologies: ["TypeScript", "PostgreSQL", "Redis", "NATS JetStream", "OpenID Connect", "OpenTelemetry", "Docker"],
    href: live("os"),
  },
  {
    slug: "immostory",
    name: "ImmoStory AI",
    descKey: "web.portfolio.projects.immostory",
    ownership: "employer",
    owner: "Product of Probex Belgium",
    stage: "production",
    status: "In production at Probex Belgium",
    featured: true,
    screenshots: [
      {
        src: immostoryShot,
        alt: "ImmoStory AI home page: a field to paste a property listing URL, which the product turns into a video.",
        caption: "The public home page of immostory.ai, a product of Probex Belgium, December 2026.",
      },
    ],
    demonstrates: "Professional AI application development",
    overview:
      "ImmoStory AI is a product of Probex Belgium, where I work as an AI application developer. It was built by a team; this page covers only my part.",
    problem:
      "An AI product has to be dependable for the people who use it every day, in more than one language and with different roles and permissions.",
    role: [
      "Lead QA for Probex's production AI applications, with structured scenario, regression and re-testing.",
      "Automated Playwright end-to-end tests, including mocked APIs and validation cases.",
      "Front-end improvements.",
      "Testing of multilingual, role-based workflows, with attention to access control and privacy.",
    ],
    challenges: [
      "Testing features that depend on AI services in a repeatable way, by mocking the APIs around them.",
      "Covering combinations of language and role without repeating every test by hand.",
    ],
    outcomes: [
      "1,200+ issues reported across Probex's AI applications, with a 98% resolution rate.",
    ],
    technologies: ["Playwright", "AI-assisted browser testing"],
    href: "https://immostory.ai",
  },
  {
    slug: "asafarim-devtools",
    name: "ASafariM DevTools",
    descKey: "web.home.apps.devtools.desc",
    ownership: "independent",
    owner: "Independent project",
    stage: "production",
    status: "Live",
    featured: true,
    screenshots: [
      {
        src: devtoolsShot,
        alt: "ASafariM DevTools: a catalogue of npm packages with version, category and a live demo link for each.",
        caption: "The package catalogue on asafarim.be, December 2026.",
      },
    ],
    demonstrates: "Open source & documentation",
    overview:
      "ASafariM DevTools is the home of the @asafarim npm packages: live demos, documentation and install instructions in one place.",
    problem:
      "A package is only reusable if someone else can judge it quickly. A readme rarely shows how a component behaves.",
    role: [
      "Author and maintainer of the packages.",
      "Design, documentation and deployment of the site.",
    ],
    architecture: [
      "Packages published to npm under the @asafarim scope.",
      "A catalogue on its own domain, with a page for each package: demo, install command and links.",
    ],
    decisions: [
      {
        choice: "Show each demo inside a sandboxed frame.",
        reason: "A package runs as published, separated from the catalogue around it.",
      },
      {
        choice: "Give the site its own domain and deployment.",
        reason: "The packages can be used and judged apart from the ASafariM applications.",
      },
    ],
    challenges: [
      "Giving a component an interface that works outside the application it was made for.",
      "Keeping demos, documentation and published versions in step.",
    ],
    outcomes: [
      "35 packages listed, 27 of them with a live demo (December 2026).",
      "The packages are public on npm, with their source on GitHub.",
    ],
    technologies: ["React", "TypeScript", "npm"],
    href: live("devtools"),
  },
  {
    slug: "igs-pharma",
    name: "IGS-Pharma",
    descKey: "web.home.apps.igsPharma.desc",
    ownership: "independent",
    owner: "Developed by ASafariM Digital",
    stage: "beta",
    status: "Webshop in early access, Android app in testing",
    featured: false,
    screenshots: [
      {
        src: igsPharmaShot,
        alt: "IGS-Pharma webshop home page with product search, categories and a notice that the shop is a preview.",
        caption: "The preview of the webshop on igs-pharma.be, December 2026. Orders are test orders until the launch in 2027.",
      },
    ],
    demonstrates: "Business workflows & operations",
    overview:
      "IGS-Pharma is a Belgian online pharmacy: a webshop for customers, a back office for the pharmacy team, and a companion mobile app.",
    problem:
      "A webshop is only the visible half. The pharmacy team needs its own place to work, and new versions must be testable without touching real customers.",
    role: [
      "Development of the shop, the back office and the mobile app.",
      "Deployment, monitoring and backups.",
    ],
    architecture: [
      "Separate web, back-office and worker services on one PostgreSQL database.",
      "A complete QA copy that runs the production images on its own database, with a demo catalogue.",
    ],
    challenges: [
      "Keeping production and QA sessions apart in the same browser.",
      "Operating it safely: encrypted nightly backups with a restore drill, and health checks that raise an alert when a state changes.",
    ],
    outcomes: [
      "One product with three surfaces: shop, back office and mobile app.",
      "The Android app is in Google Play testing.",
    ],
    technologies: ["Next.js", "React Native", "TypeScript", "PostgreSQL", "Docker"],
    href: live("igsPharma"),
  },
];

export function getCaseStudy(slug: string): CaseStudy | undefined {
  return caseStudies.find((c) => c.slug === slug);
}
