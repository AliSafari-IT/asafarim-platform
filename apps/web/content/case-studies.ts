/**
 * The six case studies on /work and /work/[slug].
 *
 * Facts come from the CV, this repository and Showcase's project write-ups.
 * For employer-owned products, describe only Ali's own contribution and
 * nothing internal: no source, architecture, customers or roadmap.
 */
import { HOME_APPS } from "./apps";

export type Ownership = "independent" | "employer";

export interface CaseStudy {
  slug: string;
  name: string;
  /** Dictionary key of the one-line description, shared with the app directory. */
  descKey: string;
  ownership: Ownership;
  /** Who owns it, shown next to the name. */
  owner: string;
  status: string;
  /** The capability it demonstrates. */
  demonstrates: string;
  overview: string;
  problem: string;
  role: string[];
  /** Left out for employer products. */
  architecture?: string[];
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
    status: "Beta, in active development",
    demonstrates: "Research software engineering",
    overview:
      "River Flow & Flood Modelling is a web platform around the WetSpa hydrological model, the model I worked on during my doctorate and at the Flanders Environment Agency.",
    problem:
      "Distributed hydrological models are usually run from files and command lines by the people who wrote them. RFFM aims to make setting up a scenario, running the model and reading the result possible in a browser.",
    role: [
      "Design, development and operation, from the hydrological method to the interface.",
      "Connecting the modelling and calibration workflow to web-based tools and visualisation.",
    ],
    architecture: [
      "A React and TypeScript interface with MapLibre GL maps.",
      "The WetSpa model behind it, run per scenario.",
      "Results returned as depth and extent maps, and as hydrographs at gauges.",
    ],
    challenges: [
      "Bringing a model from a research, FORTRAN-based code line into a modern web application.",
      "Showing spatial output and time series together, so that a flood map can be read against the hydrograph.",
    ],
    outcomes: [
      "Scenarios, model runs, calibration and flood maps available in one place at rffm.cloud.",
      "A direct line from published research to software other people can open.",
    ],
    technologies: ["React", "TypeScript", "MapLibre GL", "WetSpa"],
    href: live("rffm"),
  },
  {
    slug: "testora",
    name: "Testora",
    descKey: "web.home.apps.testora.desc",
    ownership: "independent",
    owner: "Independent project",
    status: "Live",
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
    challenges: [
      "Flaky tests: cases can be repeated per run, and a fixture can be flagged as flaky to allow retries.",
      "Making failures useful: screenshots and an AI-drafted issue report that a person reviews.",
      "Testing without touching production: targets can point at separate QA copies with their own database.",
    ],
    outcomes: [
      "Runs end-to-end suites against live ASafariM applications.",
      "Moved from a shared-platform app to a product on its own domain, with its own accounts.",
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
    status: "Beta, in active development",
    demonstrates: "Platform architecture & identity",
    overview:
      "ASafariM OS is a base platform that applications plug into for sign-in, permissions, routing, events, lifecycle and monitoring.",
    problem:
      "Each new application needs the same foundations. Building them every time is slow, and the copies drift apart. ASafariM OS provides them once.",
    role: [
      "Architecture, implementation and operation.",
      "Connecting existing applications to it one step at a time.",
    ],
    architecture: [
      "Each application describes itself in a manifest: domains, health checks, permissions and launcher entry.",
      "A central identity service handles sign-in for applications on different domains.",
      "Permissions are declared by the application and granted through roles.",
    ],
    challenges: [
      "Keeping the description honest: a drift report compares the manifests with the deployed configuration.",
      "Signing people in across separate domains, where a shared cookie is not an option.",
    ],
    outcomes: [
      "The applications in the ASafariM platform repository each carry a manifest.",
      "The application launcher is generated from those manifests instead of maintained by hand.",
    ],
    technologies: ["Next.js", "React", "TypeScript"],
    href: live("os"),
  },
  {
    slug: "immostory",
    name: "ImmoStory AI",
    descKey: "web.portfolio.projects.immostory",
    ownership: "employer",
    owner: "Product of Probex Belgium",
    status: "In production",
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
    status: "Live",
    demonstrates: "Open source & documentation",
    overview:
      "ASafariM DevTools is the home of the @asafarim npm packages: a live demo, documentation and install instructions for each one.",
    problem:
      "A package is only reusable if someone else can judge it quickly. A readme rarely shows how a component behaves.",
    role: [
      "Author and maintainer of the packages.",
      "Design, documentation and deployment of the site.",
    ],
    architecture: [
      "Packages extracted from working applications and published to npm.",
      "A documentation site on its own domain, deployed separately from asafarim.com.",
    ],
    challenges: [
      "Turning code written for one application into a package with a stable interface.",
      "Keeping demos, documentation and published versions in step.",
    ],
    outcomes: [
      "Packages can be tried in the browser before they are installed.",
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
    status: "Beta",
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
