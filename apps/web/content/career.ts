/**
 * Career profiles: three readings of the same CV (content/profile.ts), for
 * /career/[slug] and the tailored résumé at /cv?profile=<slug>. They select
 * and order; they never add a claim. The tailored résumé only changes the
 * headline, summary and order of competencies: it always lists every position
 * and publication, newest first, so that it shows no gaps.
 */
import type { CompetencyId, Experience } from "./profile";

export interface CareerProfile {
  slug: "research-data-it" | "software-engineering" | "ai-engineering";
  title: string;
  headline: string;
  summary: string;
  audience: string;
  competencies: CompetencyId[];
  /** Most relevant positions, most relevant first. */
  experience: Experience["id"][];
  caseStudies: string[];
  publications: string[];
}

export const careerProfiles: CareerProfile[] = [
  {
    slug: "research-data-it",
    title: "Research Data & Scientific Software Engineering",
    headline: "Research Data & Scientific Software Engineer",
    summary:
      "I have been on both sides of research software: as the doctoral researcher who depends on a model, and as the engineer who maintains it. I help researchers build reliable, accessible and reproducible workflows through practical engineering, documentation and collaboration.",
    audience: "Universities, research institutions and environmental agencies",
    competencies: ["research-software", "research-data", "modelling", "platform", "open-source"],
    experience: ["vmm", "asafarim", "xitechnix", "irc"],
    caseStudies: ["rffm", "asafarim-devtools"],
    publications: ["residual-transformation-2015", "wetspa-ungaged-2014", "wetspa-dmip2-2012", "dmip2-results-2012"],
  },
  {
    slug: "software-engineering",
    title: "Full-Stack & Platform Engineering",
    headline: "Full-Stack & Platform Engineer",
    summary:
      "I build and maintain web applications from database schema to deployment: ASP.NET Core and React in a company team, Next.js, Node.js and PostgreSQL in my own products. I operate what I build, so I design for monitoring, access control and the next change.",
    audience: "Software companies, enterprise IT departments and SaaS teams",
    competencies: ["full-stack", "platform", "quality", "open-source"],
    experience: ["xitechnix", "asafarim", "probex", "irc"],
    caseStudies: ["asafarim-os", "igs-pharma", "asafarim-devtools"],
    publications: [],
  },
  {
    slug: "ai-engineering",
    title: "AI Engineering & Software Quality",
    headline: "AI Application Developer & Quality Engineer",
    summary:
      "I work on AI applications that are already in production, and on the testing that keeps them dependable. A research background in calibration and uncertainty shapes how I judge a model's output: measure it, and know when not to trust it.",
    audience: "AI companies, product companies and digital transformation teams",
    competencies: ["ai", "quality", "full-stack", "modelling", "platform"],
    experience: ["probex", "asafarim", "xitechnix"],
    caseStudies: ["immostory", "testora"],
    publications: ["residual-transformation-2015"],
  },
];

export function getCareerProfile(slug: string | undefined): CareerProfile | undefined {
  return careerProfiles.find((p) => p.slug === slug);
}
