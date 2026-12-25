import type { MetadataRoute } from "next";
import { getPlatformLinks } from "@asafarim/ui";
import { careerProfiles } from "../content/career";
import { caseStudies } from "../content/case-studies";
import { getIndexableTools, hasListedTools } from "../lib/tools/catalogue";
import { toolSitemapEntries } from "../lib/tools/sitemap";

const routes = [
  "",
  "/about",
  "/expertise",
  "/experience",
  "/work",
  ...caseStudies.map((c) => `/work/${c.slug}`),
  "/research",
  "/publications",
  "/career",
  ...careerProfiles.map((p) => `/career/${p.slug}`),
  "/cv",
  "/studio",
  "/studio/projects",
  "/studio/services",
  "/contact",
  "/privacy",
  "/cookies",
  "/terms",
];

export default function sitemap(): MetadataRoute.Sitemap {
  const { web } = getPlatformLinks();
  const pages = routes.map((route) => ({
    url: `${web}${route}`,
    lastModified: new Date(),
    changeFrequency: route === "" ? ("weekly" as const) : ("monthly" as const),
    priority: route === "" ? 1 : 0.7,
  }));
  return [...pages, ...toolSitemapEntries(web, hasListedTools(), getIndexableTools())];
}
