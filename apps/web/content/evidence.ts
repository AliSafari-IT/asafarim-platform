/**
 * The studio's case notes: a problem, what was built, and the result.
 * State a figure only when there is a record of it.
 *
 * confidentiality:
 *  - "public"    → link points to a public repo/package/live app
 *  - "described" → real work, described from experience; no public link
 */
export type Confidentiality = "public" | "described";

export interface ProblemSolved {
  problem: string;
  solution: string;
  result: string;
  link?: string;
  linkLabel?: string;
  technologies: string[];
  confidentiality: Confidentiality;
}

/** Selected work, grouped by the problem it solved — not by tech stack. */
export const workByProblem: ProblemSolved[] = [
  {
    problem: "Every new app meant rebuilding login, roles, and user data from scratch.",
    solution:
      "Designed a shared identity package (Auth.js + PostgreSQL + RBAC) once, then reused it across every app on the ASafariM Platform — this site, the Hub, the Admin console, and beyond.",
    result: "One account and one role system now cover 10+ apps.",
    link: "https://github.com/AliSafari-IT/asafarim-platform",
    linkLabel: "View the platform",
    technologies: ["Next.js", "Auth.js", "PostgreSQL", "Prisma"],
    confidentiality: "public",
  },
  {
    problem: "Manual end-to-end testing was slow, inconsistent, and delayed releases.",
    solution:
      "Built a platform that generates TestCafe suites from the UI, wires them into GitHub Actions, and streams results back live over SignalR.",
    result: "Tests that run on every change, with results visible while they run.",
    technologies: [".NET 8", "React", "TestCafe", "SignalR"],
    confidentiality: "described",
  },
  {
    problem: "An operations team had no real-time visibility into IoT device state.",
    solution:
      "Delivered a live dashboard with SignalR push updates, role-based access control, and device management built for concurrent, always-on use.",
    result: "Device status pushed to the browser as it changes.",
    technologies: ["React", ".NET 8", "SignalR", "PostgreSQL"],
    confidentiality: "described",
  },
  {
    problem: "Students and tutors had no structured way to find and book each other.",
    solution:
      "Built an AI-assisted matching platform handling inquiries, quotes, bookings, wallets, and tutor verification end to end.",
    result: "A working two-sided marketplace running in production.",
    technologies: ["Next.js", "PostgreSQL", "AI"],
    confidentiality: "public",
  },
  {
    problem: "Environmental data needed to become decision-ready models, not spreadsheets.",
    solution:
      "Research-grade numerical modeling applied to river-flow simulation — the same data-first discipline now applied to software: measure first, then build.",
    result: "A research background that still shapes how systems here are designed and verified.",
    technologies: ["Numerical modeling", "R", "Data analysis"],
    confidentiality: "described",
  },
];
