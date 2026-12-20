/**
 * Site-wide content for the public ASafariM Digital website.
 * Company-facing voice: the studio builds and operates full-stack and
 * AI application systems end to end. Keep copy changes here, not in page files.
 */

export const site = {
  name: "ASafariM Digital",
  title: "ASafariM Digital — Full-Stack & AI Application Studio in Belgium",
  description:
    "ASafariM Digital is a Belgium-based full-stack & AI application studio run by Ali Safari. We design, build, and operate production platforms — identity and data layers, real-time dashboards, and AI-assisted tools — free, open-source products you can use today.",

  organization: {
    name: "ASafariM Digital",
    jobTitle: "Full-Stack & AI Application Studio",
  },

  hero: {
    kicker: "ASafariM Digital · Systems studio",
    title: "ASafariM Digital builds full-stack and AI application systems that ship and stay up.",
    lede: "From engineering hydrology research to production web platforms: we design, build, and operate systems end to end — identity and data layers, real-time dashboards, and AI-assisted tools, not slide decks.",
  },

  /** "Now" line under the hero — what the studio is focused on. */
  now: {
    label: "Now",
    text: "Partnering with engineering teams and product companies to ship AI-assisted tools, internal platforms, and customer-facing applications.",
  },

  principles: [
    {
      title: "Measure, then build",
      body: "A research background means claims get checked against data before they ship as features.",
    },
    {
      title: "One system, not a demo",
      body: "Production means monitored, documented, and still running next quarter — not a local screen recording.",
    },
    {
      title: "Own the whole stack",
      body: "Database schema, API, interface, and deployment are one continuous responsibility, not four hand-offs.",
    },
    {
      title: "Reuse before rebuilding",
      body: "Identity, design tokens, and deployment patterns are built once and shared — ten-plus apps run on the same foundation.",
    },
  ],

  timeline: [
    {
      time: "Education",
      title: "B.Sc. & M.Sc., Natural Resources Engineering — Tehran University",
    },
    {
      time: "Education",
      title: "PhD, Engineering Hydrology — VUB, Brussels",
      meta: "Numerical modeling of river systems",
    },
    {
      time: "2018–2019",
      title: "Research internship — Flanders Environment Agency (VMM)",
      meta: "Hydrologic modeling (FORTRAN, WetSpa) for river-flow simulation",
    },
    {
      time: "2020",
      title: "Internship — IRC Engineering",
      meta: "Energy consumption visualization (C#, R.Net)",
    },
    {
      time: "2020",
      title: "Applied Information Technology — Programming, Thomas More",
      meta: "Transition into full-stack software engineering",
    },
    {
      time: "2020–2023",
      title: "Full-stack scientific application developer — XiTechniX",
      meta: ".NET + React applications for scientific and business domains",
    },
    {
      time: "2023–2026",
      title: "Building the ASafariM product ecosystem",
      meta: "10+ apps in production, 8 open-source packages",
    },
    {
      time: "2026 →",
      title: "AI / Full-stack application developer — Probex Belgium, Genk",
      meta: "Production AI apps: LLM features, retrieval pipelines and automation",
    },
  ],

  platformMap: {
    heading: "How the pieces connect",
    body: "One identity layer, four doors. Everything below shares the same auth, database, and design system.",
    center: { name: "Identity & Data", meta: "Auth.js · PostgreSQL · RBAC" },
    nodes: [
      { name: "Web", meta: "public · you are here" },
      { name: "Hub", meta: "signed-in workspace" },
      { name: "Showcase", meta: "public gallery" },
      { name: "Admin", meta: "role-gated console" },
      { name: "Production apps", meta: "Vionto · EduMatch · Ops Hub · Content Gen" },
    ],
  },

  intro: {
    heading: "A studio, not an agency",
    body: "Architecture, implementation, and operations sit under one roof. Ten-plus apps run on the ASafariM Platform today — sharing one identity system, one design language, and one deploy pipeline.",
  },

  stats: [
    { label: "Years building software", value: "5+" },
    { label: "Apps in production", value: "10+" },
    { label: "Open-source packages", value: "8" },
  ],

  platform: {
    heading: "One platform, many doors",
    body: "Everything the studio ships lives on the ASafariM Platform: this website is the front door, the Showcase is the gallery of working software, and the Hub is the signed-in workspace where apps and tools launch from one account.",
    items: [
      {
        title: "ASafariM Digital",
        text: "The public studio — services, projects, and contact.",
      },
      {
        title: "ASafariM Showcase",
        text: "Live demos and case studies you can open and try.",
      },
      {
        title: "ASafariM Hub",
        text: "One sign-in for every app: launcher, profile, and settings.",
      },
    ],
  },

  contact: {
    email: "contact@asafarim.com",
    location: "Hasselt, Belgium",
    availability: "Available for project partnerships — remote friendly",
    responseTime: "Replies within 24–48 hours",
    github: "https://github.com/AliSafari-IT",
    projectTypes: [
      "Full-stack web applications",
      "APIs and platform architecture",
      "Dashboards and internal tools",
      "Deployment and VPS operations",
      "Scientific / data-driven software",
    ],
  },

  about: {
    lede: "ASafariM Digital is a software studio built on a research background: data-first engineering, full-stack ownership, and no hand-offs.",
    story: [
      {
        title: "From river models to web platforms",
        body: "The studio's roots are in numerical modeling and engineering hydrology — PhD-level research at VUB Brussels on river systems, followed by applied software engineering. That background still shapes how systems here are built: measure first, model carefully, then ship.",
      },
      {
        title: "Production experience",
        body: "Years of full-stack scientific application development across .NET + React platforms, IoT dashboards, and internal tools — and since then, a steadily growing ecosystem of self-built products on the ASafariM Platform.",
      },
      {
        title: "Built in the open",
        body: "The platform this site runs on is itself a public project: a monorepo where the identity system, design tokens, and deployment pipeline are on display. Eight open-source npm packages under @asafarim have come out of it.",
      },
    ],
    craft: [
      "TypeScript and React on the front, Node.js on the back",
      "PostgreSQL as the source of truth, Prisma on top",
      "One shared authentication and role system across every app",
      "Docker, Caddy/nginx, and calm VPS operations",
      "AI where it genuinely removes work, not where it demos well",
    ],
  },
} as const;
