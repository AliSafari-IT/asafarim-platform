import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { ClassicTemplate } from "../../components/tailoring/templates/Classic";
import { cvFingerprint } from "../documentPdfs/fingerprint";
import { groundResearch } from "../extraction/ai/grounding";
import { mergeAiExtraction, parseAiExtractionOutput } from "../extraction/ai/schema";
import { extractProfileFromText } from "../extraction/profileExtractor";
import { parseTailoredResumeContent, mergeTailoringSuggestions } from "../tailoring/ai/schema";
import { buildProfileText } from "../tailoring/buildProfileText";
import { selectTailoringInputs } from "../tailoring/selection/select";
import { profileHasChanges } from "./changes";
import { parseProfileContent } from "./contract";
import { keywordFitOutput } from "../tailoring/fit/keyword";
import type { FitSource } from "../tailoring/fit/contract";
import { applyResearchVisibility, citationParts, groupPublications, normalizeDoi, publicationHref } from "./research";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const article = {
  type: "journal_article",
  title: "Rainfall-runoff modelling without calibration data",
  authors: "Example, R., & Roe, J.",
  venue: "J. Hydrol. 12(3)",
  publishedOn: "2016-04",
  doi: "10.1000/xyz123",
  peerReviewed: true,
};
const profile = parseProfileContent({
  fullName: "Robin Example",
  publications: [
    { type: "dataset", title: "Soil moisture dataset", publishedOn: "2015" },
    { ...article, title: "Older article", publishedOn: "2012", doi: null },
    article,
  ],
  research: [{ kind: "grant", title: "PhD fellowship", organization: "Example Fund", startedOn: "2012", endedOn: "2016" }],
});
const noEvidence = { professional: [], motivation: [] } as unknown as Parameters<typeof selectTailoringInputs>[0]["evidence"];

describe("publications and research", () => {
  it("reads profiles and CVs saved before the fields existed", () => {
    expect(parseProfileContent({}).publications).toEqual([]);
    expect(parseTailoredResumeContent({}).research).toEqual([]);
  });

  it("normalizes a pasted DOI and links to it", () => {
    for (const typed of ["https://doi.org/10.1000/xyz123", "doi: 10.1000/xyz123", " 10.1000/xyz123. "]) {
      expect(normalizeDoi(typed)).toBe("10.1000/xyz123");
    }
    expect(publicationHref({ doi: "10.1000/a#b", url: null })).toBe("https://doi.org/10.1000/a%23b");
    expect(normalizeDoi("https://doi.org/10.1000/a%23b")).toBe("10.1000/a#b");
    expect(normalizeDoi("10.1000/a%23b")).toBe("10.1000/a%23b");
    expect(normalizeDoi("https://doi.org/10.1000/a%zz")).toBe("10.1000/a%zz");
    expect(() => parseProfileContent({ publications: [{ title: "X", url: "javascript:alert(1)" }] })).toThrow();
  });

  it("groups by type, newest first, and writes one reference", () => {
    const groups = groupPublications(profile.publications);
    expect(groups.map((g) => g.type)).toEqual(["journal_article", "dataset"]);
    expect(groups[0]!.entries.map((e) => e.publishedOn)).toEqual(["2016-04", "2012"]);
    expect(citationParts(groups[0]!.entries[0]!)).toEqual({
      lead: "Example, R., & Roe, J. (2016). ",
      title: "Rainfall-runoff modelling without calibration data.",
      tail: " J. Hydrol. 12(3).",
    });
    // No authors: the title leads, never a bare "(2015).".
    expect(citationParts({ ...groups[0]!.entries[0]!, authors: null })).toEqual({
      lead: "",
      title: "Rainfall-runoff modelling without calibration data",
      tail: " (2016). J. Hydrol. 12(3).",
    });
  });

  it("counts an edited publication as a change, a blank row as none", () => {
    const edited = structuredClone(profile);
    edited.publications[0]!.venue = "Zenodo";
    expect(profileHasChanges(profile, edited)).toBe(true);
    const blank = structuredClone(profile);
    blank.publications.push({ ...blank.publications[0]!, title: " " });
    expect(profileHasChanges(profile, blank)).toBe(false);
  });

  it("copies them into the CV and shows them unless this CV hides them", () => {
    const content = mergeTailoringSuggestions(profile, null);
    expect(content.publications).toEqual(profile.publications);
    const html = renderToStaticMarkup(createElement(ClassicTemplate, { content, language: "nl" }));
    expect(html).toContain("Tijdschriftartikelen");
    expect(html).toContain('href="https://doi.org/10.1000/xyz123"');
    expect(html).toContain("PhD fellowship");
    const hidden = applyResearchVisibility(content, false);
    expect(renderToStaticMarkup(createElement(ClassicTemplate, { content: hidden }))).not.toContain("cv-publications");
    expect(applyResearchVisibility(content, null)).toBe(content);
  });

  it("changes the PDF fingerprint only when hidden", () => {
    const base = { content: {}, outputLanguage: null, skillsLayout: null, skillsParagraph: null, profileVersionContent: {}, photo: null };
    // The value from before the switch existed: old PDFs must stay current.
    expect(cvFingerprint(base)).toBe("5f201cb14f94bd079488ecab39aa2c5e1ce2449ed5b6b04e22b5a6e32d157eb9");
    expect(cvFingerprint({ ...base, researchHidden: true })).not.toBe(cvFingerprint(base));
  });

  it("sends titles but never author names to a prompt", () => {
    const { text } = buildProfileText(profile);
    expect(text).toContain("Journal article: Rainfall-runoff modelling without calibration data (J Hydrol 12(3), 2016-04, peer-reviewed).");
    expect(text).not.toContain("Roe");
  });

  it("never reads a title's own wording as a denial or as years of experience", () => {
    const titled = parseProfileContent({
      publications: [
        { title: "Flood forecasting without Python" },
        { title: "10 years of hydrology observations" },
      ],
    });
    const { coverage } = selectTailoringInputs({
      profile: titled,
      jobText: "Requirements:\n- Experience with Python\n- At least 5 years of hydrology experience",
      evidence: noEvidence,
    });
    expect(coverage.length).toBeGreaterThan(0);
    for (const c of coverage) expect(["unmet", "conflict"]).not.toContain(c.status);
    expect(coverage.find((c) => /5 years/.test(c.text))?.status).not.toBe("supported");
  });

  it("lets a title with 'without' back a requirement in the keyword check", () => {
    const titled = parseProfileContent({ publications: [{ title: "Python modelling without calibration data" }] });
    const selection = selectTailoringInputs({ profile: titled, jobText: "Requirements:\n- Experience with Python", evidence: noEvidence });
    const source: FitSource = { id: "pubs", kind: "profile", label: "Publications", text: buildProfileText(titled).text };
    const { assessments } = keywordFitOutput(selection, [source]);
    expect(assessments[0]).toMatchObject({ judgment: "direct", citations: [{ sourceId: "pubs" }] });
  });

  it("keeps the sentences of an activity's description apart", () => {
    const described = parseProfileContent({
      research: [{ kind: "project", title: "Observatory", description: "No Kubernetes experience. Built Python models" }],
    });
    expect(buildProfileText(described).text).toContain("Project: Observatory. No Kubernetes experience. Built Python models.");
    const { coverage } = selectTailoringInputs({ profile: described, jobText: "Requirements:\n- Experience with Python", evidence: noEvidence });
    expect(coverage[0]!.status).toBe("supported");
  });

  it("drops irrelevant references, not roles, when the profile is over budget", () => {
    const long = parseProfileContent({
      experience: [{ title: "Hydrologist", employer: "Example Lab", summary: "Built Python models." }],
      publications: Array.from({ length: 100 }, (_, i) => ({ title: `Study number ${i} about an unrelated and rather long topic` })),
    });
    const { profileText, omittedSentences } = selectTailoringInputs({
      profile: long,
      jobText: "Requirements:\n- Experience with Python",
      evidence: noEvidence,
      profileBudget: 2000,
    });
    expect(profileText).toContain("Built Python models.");
    expect(profileText.length).toBeLessThanOrEqual(2000);
    expect(omittedSentences).toBeGreaterThan(0);
  });
});

describe("reading publications from a CV", () => {
  it("rules: takes an APA reference apart and keeps any other whole", () => {
    const { content } = extractProfileFromText(
      [
        "Robin Example",
        "Experience",
        "Hydrologist at Example Lab 2012 - 2016",
        "Publications",
        "1. Example, R., & Roe, J. (2016). Rainfall-runoff modelling in",
        "small catchments. Journal of Examples, 12(3), 1-10. https://doi.org/10.1000/xyz123",
        "2. Example R, Roe J, A second study, Proc. Example Conf., 2014",
      ].join("\n"),
    );
    expect(content.publications).toHaveLength(2);
    expect(content.publications[0]).toMatchObject({
      title: "Rainfall-runoff modelling in small catchments",
      authors: "Example, R., & Roe, J.",
      venue: "Journal of Examples, 12(3), 1-10",
      publishedOn: "2016",
      doi: "10.1000/xyz123",
    });
    expect(content.publications[1]).toMatchObject({ title: "Example R, Roe J, A second study, Proc. Example Conf., 2014", authors: null });
  });

  it("rules: a job title starting with the word is not a heading", () => {
    const { content } = extractProfileFromText("Robin Example\nExperience\nPublications Manager at Example 2012 - 2016\nLed the team");
    expect(content.publications).toEqual([]);
  });

  it("AI: one malformed entry does not fail the reply, an invented one is dropped", () => {
    const output = parseAiExtractionOutput({
      publications: [
        { ...article, doi: "https://doi.org/10.1000/xyz123" },
        { title: "" },
        { type: "poem", title: "Invented paper", publishedOn: "soon" },
      ],
      research: [{ kind: "grant", title: "PhD fellowship", organization: "Made-up Fund", startedOn: "2012" }],
    });
    expect(output.publications).toHaveLength(2);
    const grounded = groundResearch(
      mergeAiExtraction(output),
      "Example, R., & Roe, J. (2016). Rainfall-runoff mod-\nelling without calibration data. J. Hydrol. 12(3). doi:10.1000/xyz123\nPhD fellowship, 2012",
    );
    expect(grounded.publications).toHaveLength(1);
    expect(grounded.publications[0]).toMatchObject({ doi: "10.1000/xyz123", venue: "J. Hydrol. 12(3)", peerReviewed: false });
    expect(grounded.research[0]).toMatchObject({ organization: null, startedOn: "2012" });
  });

  it("AI: keeps a month or a peer-review mark only where the CV states it", () => {
    const titles = ["First study", "Second study", "Third study"];
    const ground = (source: string, publishedOn = "2016-04") =>
      groundResearch(
        mergeAiExtraction(parseAiExtractionOutput({ publications: titles.map((title) => ({ title, publishedOn, peerReviewed: true })) })),
        source,
      ).publications;
    const list = "1. Roe, J. (2016). First study.\n2. Roe, J. (2016). Second\nstudy. [peer-reviewed]\n3. Roe, J. (2016). Third study.";
    expect(ground(`Code review and mentoring\nPublications\n${list}`).map((e) => e.peerReviewed)).toEqual([false, true, false]);
    expect(ground(`Peer-reviewed articles\n${list}`).every((e) => e.peerReviewed)).toBe(true);
    expect(ground(`Peer-reviewed articles\n1. Other\nPreprints\n${list}`).map((e) => e.peerReviewed)).toEqual([false, true, false]);

    expect(ground(list)[0]!.publishedOn).toBe("2016");
    for (const stated of ["April 2016", "avr. 2016", "04/2016", "2016-04", "(2016, April)"]) {
      expect(ground(`${stated}\n${list}`)[0]!.publishedOn, stated).toBe("2016-04");
    }
    expect(ground(`14/2016\n${list}`)[0]!.publishedOn).toBe("2016");
    expect(ground(list, "2017-04")[0]!.publishedOn).toBeNull();
  });
});
