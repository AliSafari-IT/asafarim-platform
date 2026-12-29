import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { careerProfiles } from "../content/career";
import { caseStudies } from "../content/case-studies";
import * as profile from "../content/profile";
import sitemap from "../app/sitemap";
import webDictionaries from "./i18n-dictionaries";
import { pick } from "./pick";
import { profilePageJsonLd, publicationsJsonLd } from "./structured-data";

const { competencies, experience, publications, researchProjects } = profile;

describe("portfolio content", () => {
  it("career profiles only point at content that exists", () => {
    for (const p of careerProfiles) {
      expect(() => pick(competencies, p.competencies), p.slug).not.toThrow();
      expect(() => pick(experience, p.experience), p.slug).not.toThrow();
      expect(() => pick(publications, p.publications), p.slug).not.toThrow();
      const slugs = caseStudies.map((c) => c.slug);
      for (const slug of p.caseStudies) expect(slugs, p.slug).toContain(slug);
    }
  });

  it("research projects cite publications that exist", () => {
    for (const r of researchProjects) expect(() => pick(publications, r.publicationIds), r.id).not.toThrow();
  });

  it("describes each case study in every translated locale", () => {
    for (const study of caseStudies) {
      for (const locale of ["en", "nl", "fr", "de"] as const) {
        expect(webDictionaries[locale]?.[study.descKey], `${locale}: ${study.slug}`).toBeTruthy();
      }
    }
  });

  it("has home page copy for every competency", () => {
    for (const c of competencies) {
      expect(webDictionaries.en?.[`web.portfolio.expertise.${c.id}.title`]).toBe(c.title);
    }
  });

  it("leads with RFFM and marks how far each project is", () => {
    expect(caseStudies.filter((c) => c.featured).map((c) => c.slug)).toEqual(["rffm", "testora", "asafarim-os", "immostory", "asafarim-devtools"]);
    for (const c of caseStudies) expect(webDictionaries.en?.[`web.portfolio.stage.${c.stage}`], c.slug).toBeTruthy();
  });

  it("shows a screenshot on every project card", () => {
    for (const c of caseStudies) expect(c.screenshots.length, c.slug).toBeGreaterThan(0);
  });

  it("marks ImmoStory as employer-owned, without its architecture or a repository", () => {
    const immo = caseStudies.find((c) => c.slug === "immostory");
    expect(immo?.ownership).toBe("employer");
    expect(immo?.architecture).toBeUndefined();
    expect(immo?.repository).toBeUndefined();
  });

  it("publishes no private contact details", () => {
    const source = ["profile", "career", "case-studies", "site"]
      .map((f) => readFileSync(path.join(__dirname, "..", "content", `${f}.ts`), "utf8"))
      .join("\n");
    expect(source).not.toMatch(/@gmail\.com/i);
    expect(source).not.toMatch(/\+32|\btel:/);
  });
});

describe("structured data", () => {
  const origin = "https://asafarim.com";

  it("describes the person on a ProfilePage", () => {
    expect(profilePageJsonLd(origin)).toMatchObject({ "@type": "ProfilePage", mainEntity: { "@type": "Person", name: "Ali Safari", honorificSuffix: "PhD" } });
  });

  it("lists every publication, with a DOI only where one is recorded", () => {
    const graph = publicationsJsonLd(origin)["@graph"];
    expect(graph).toHaveLength(publications.length);
    expect(graph.filter((a) => "identifier" in a)).toHaveLength(publications.filter((p) => p.doi).length);
  });
});

describe("sitemap", () => {
  it("lists every case study and career profile once", () => {
    const urls = sitemap().map((e) => new URL(e.url).pathname);
    expect(new Set(urls).size).toBe(urls.length);
    for (const c of caseStudies) expect(urls).toContain(`/work/${c.slug}`);
    for (const p of careerProfiles) expect(urls).toContain(`/career/${p.slug}`);
  });
});
