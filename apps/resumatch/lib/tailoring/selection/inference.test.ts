import { describe, expect, it } from "vitest";
import { parseProfileContent } from "../../profile/contract";
import { NO_EVIDENCE } from "../../evidence/prompt";
import { keywordFitOutput } from "../fit/keyword";
import { textStems } from "../jobFit";
import { coveredMonths, roleSpans, selectTailoringInputs } from "./select";

/** Synthetic fixtures only: no real CV or posting text. */

const NOW = new Date("2026-12-01T00:00:00Z");

const JOB = [
  "Integration Engineer",
  "Your profile:",
  "- At least 2 years of hands-on software development experience.",
  "- Experience with part of our stack: TypeScript, React, Vue.js, Vite, Laravel, MySQL.",
  "- At least 3 years of experience with Kubernetes.",
  "- You build RESTful services in Node.js.",
].join("\n");

const profile = (experience: unknown[], skills: string[] = []) =>
  parseProfileContent({ headline: "Developer", skills: skills.map((name) => ({ name })), experience });

const select = (p: ReturnType<typeof profile>) => selectTailoringInputs({ profile: p, jobText: JOB, evidence: NO_EVIDENCE, now: NOW });
const byText = (sel: ReturnType<typeof select>, start: string) => sel.coverage.find((c) => c.text.startsWith(start))!;

describe("equivalent technology spellings", () => {
  it("treats Node.js / NodeJS / Node, Vue.js / Vue, K8s / Kubernetes and RESTful / REST as one term", () => {
    expect(textStems("Node.js")).toEqual(textStems("node"));
    expect(textStems("NodeJS")).toEqual(textStems("Node"));
    expect(textStems("Vue.js")).toEqual(textStems("Vue"));
    expect(textStems("K8s")).toEqual(textStems("Kubernetes"));
    expect(textStems("RESTful")).toEqual(textStems("REST"));
  });

  it("leaves words that name a built-in object property alone", () => {
    expect([...textStems("constructor")]).toEqual(["constr"]);
    expect([...textStems("toString valueOf")].every((s) => typeof s === "string")).toBe(true);
  });

  it("supports a requirement written with the other spelling", () => {
    const sel = select(profile([{ title: "Backend developer", startedOn: "2022-01", isCurrent: true, summary: "Built REST services on Node and Postgres." }]));
    expect(byText(sel, "You build RESTful").status).toBe("supported");
  });
});

describe("years of experience from dated roles", () => {
  it("counts months with overlaps once, and a bare year conservatively", () => {
    expect(coveredMonths([[0, 11], [6, 17]])).toBe(18);
    expect(coveredMonths([[0, 5], [12, 17]])).toBe(12);
    const spans = roleSpans(
      profile([
        { title: "A", startedOn: "2019", endedOn: "2021" },
        { title: "B", startedOn: "2025-01", isCurrent: true },
        { title: "C", startedOn: "2020-01" },
      ]),
      NOW,
    );
    expect(spans[0]![1] - spans[0]![0] + 1).toBe(14); // Dec 2019 to Jan 2021
    expect(spans[1]![1] - spans[1]![0] + 1).toBe(24); // Jan 2025 to Dec 2026
    expect(spans[2]).toBeNull(); // no end and not current: unknown
  });

  it("counts a planned end date only up to now, and a role that has not started not at all", () => {
    const [planned, future] = roleSpans(
      profile([
        { title: "A", startedOn: "2026-01", endedOn: "2029-12" },
        { title: "B", startedOn: "2027-03", endedOn: "2028-12" },
      ]),
      NOW,
    );
    expect(planned![1] - planned![0] + 1).toBe(12); // Jan to Dec 2026
    expect(future).toBeNull();
    const sel = select(profile([{ title: "Platform engineer", startedOn: "2026-01", endedOn: "2029-12", summary: "Ran Kubernetes clusters." }]));
    expect(byText(sel, "At least 3 years of experience with Kubernetes").status).toBe("unknown");
  });

  it("supports '2 years of software development' from two dated developer roles that never say 'years'", () => {
    const sel = select(
      profile([
        { title: "Software developer", startedOn: "2023-03", endedOn: "2024-02", summary: "Built internal software tools." },
        { title: "Full-stack developer", startedOn: "2024-06", isCurrent: true, summary: "Development of web software in TypeScript." },
      ]),
    );
    const c = byText(sel, "At least 2 years");
    expect(c.status).toBe("supported");
    expect(c.yearsFromRoles).toBeGreaterThanOrEqual(2);
    const out = keywordFitOutput(sel, sel.sources.map((s) => ({ id: s.id, kind: "profile", text: s.text, label: s.label })));
    const index = sel.coverage.indexOf(c);
    expect(out.assessments[index]!.judgment).toBe("direct");
  });

  it("stays unknown when the relevant roles add up to fewer years", () => {
    const sel = select(profile([{ title: "Software developer", startedOn: "2026-01", isCurrent: true, summary: "Software development." }]));
    expect(byText(sel, "At least 2 years").status).toBe("unknown");
  });

  it("does not count roles that are not about the requirement", () => {
    const sel = select(
      profile([
        { title: "Software developer", startedOn: "2020-01", endedOn: "2025-12", summary: "Built software with React." },
        { title: "Platform engineer", startedOn: "2025-01", isCurrent: true, summary: "Ran Kubernetes clusters." },
      ]),
    );
    // Kubernetes appears only in the 2-year role: under the 3 asked.
    expect(byText(sel, "At least 3 years of experience with Kubernetes").status).toBe("unknown");
    // The same requirement, once the Kubernetes role is long enough.
    const longer = select(profile([{ title: "Platform engineer", startedOn: "2022-01", isCurrent: true, summary: "Ran Kubernetes clusters." }]));
    expect(byText(longer, "At least 3 years of experience with Kubernetes")).toMatchObject({ status: "supported", yearsFromRoles: 5 }); // Jan 2022 to Dec 2026
  });
});

describe("partial coverage", () => {
  it("marks a 'part of our stack' line partial when some named technologies are backed", () => {
    const sel = select(profile([], ["TypeScript", "React"]));
    const c = byText(sel, "Experience with part of our stack");
    expect(c.status).toBe("unknown");
    expect(c.partial).toBe(true);
    const out = keywordFitOutput(sel, sel.sources.map((s) => ({ id: s.id, kind: "profile", text: s.text, label: s.label })));
    expect(out.assessments[sel.coverage.indexOf(c)]!.judgment).toBe("partial");
  });

  it("is not partial when nothing of it is backed", () => {
    const sel = select(profile([], ["Excel"]));
    expect(byText(sel, "Experience with part of our stack").partial).toBe(false);
  });
});
