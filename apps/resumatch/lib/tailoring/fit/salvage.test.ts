import { describe, expect, it } from "vitest";
import { MAX_CITATIONS, MAX_EXPLANATION_CHARS, MAX_MODEL_REQUIREMENTS, MAX_QUOTE_CHARS, type FitSource } from "./contract";
import { parseFitModelOutputLenient } from "./salvage";
import { validateFitOutput } from "./validate";

const STACK =
  "Experience with part of our stack. Frontend: TypeScript, React, Vue.js, Vite, Tailwind CSS. Backend: PHP Laravel, Node.js, MySQL, PostgreSQL. " +
  "You do not need to know all of it: you learn the rest on the job, together with colleagues who have been there, and we give you the time and the support to do it well, at your own pace.";

const JOB = `Integration Engineer
- At least 2 years of hands-on software development experience.
- ${STACK}
- Fluent in Dutch`;

const SOURCES: FitSource[] = [
  { id: "skills", kind: "profile", text: "Skills: TypeScript, React, Node.js, PostgreSQL.", label: "skills" },
  { id: "languages", kind: "profile", text: "Languages: Dutch (native).", label: "languages" },
];

const req = (key: string, quote: string, extra: Record<string, unknown> = {}) => ({
  key,
  quote,
  priority: "required",
  category: "skill",
  essential: false,
  anyOf: null,
  ...extra,
});

const assess = (key: string, extra: Record<string, unknown> = {}) => ({
  key,
  judgment: "unknown",
  citations: [],
  explanation: "The sources do not say.",
  equivalence: null,
  ...extra,
});

const validate = (output: ReturnType<typeof parseFitModelOutputLenient>["output"]) =>
  validateFitOutput({ output, jobText: JOB, sources: SOURCES, method: "ai", completeness: { jobTruncated: false, profileSentencesOmitted: 0 } });

describe("job fit reply salvage", () => {
  it("passes a valid reply through untouched", () => {
    const reply = { requirements: [req("r1", "Fluent in Dutch")], moreRequirementsOmitted: false, assessments: [assess("r1")] };
    const parsed = parseFitModelOutputLenient(reply);
    expect(parsed.salvage).toBeNull();
    expect(parsed.output).toEqual(reply);
  });

  it("keeps the rest of the reply when one quote is over the cap, and the cut quote still validates", () => {
    expect(STACK.length).toBeGreaterThan(MAX_QUOTE_CHARS);
    const reply = {
      requirements: [req("r1", "At least 2 years of hands-on software development experience.", { category: "experience" }), req("r2", STACK)],
      moreRequirementsOmitted: false,
      assessments: [
        assess("r1"),
        assess("r2", { judgment: "partial", citations: [{ sourceId: "skills", quote: "Skills: TypeScript, React, Node.js, PostgreSQL." }], explanation: "Part of the stack." }),
      ],
    };
    const parsed = parseFitModelOutputLenient(reply);
    expect(parsed.salvage).toMatchObject({ dropped: 0, repaired: 1 });
    expect(parsed.salvage!.paths).toContain("requirements.#.quote");
    expect(parsed.output.requirements[1]!.quote.length).toBeLessThanOrEqual(MAX_QUOTE_CHARS);
    expect(STACK.startsWith(parsed.output.requirements[1]!.quote)).toBe(true);

    const analysis = validate(parsed.output);
    expect(analysis.requirements).toHaveLength(2);
    expect(analysis.validation.requirementsRejected).toBe(0);
    expect(analysis.assessments[1]).toMatchObject({ judgment: "partial" });
  });

  it("repairs fields to the cautious default and ignores extra fields", () => {
    const reply = {
      requirements: [req("r1", "Fluent in Dutch", { priority: "must", category: "languages", essential: "yes", anyOf: "", note: "x" })],
      moreRequirementsOmitted: "no",
      assessments: [assess("r1", { judgment: "direct", citations: [{ sourceId: "languages", quote: "Dutch (native)" }], explanation: "x".repeat(400), extra: 1 })],
      summary: "extra",
    };
    const { output, salvage } = parseFitModelOutputLenient(reply);
    expect(salvage).not.toBeNull();
    expect(output.requirements[0]).toEqual({ key: "r1", quote: "Fluent in Dutch", priority: "unclear", category: "other", essential: false, anyOf: null });
    expect(output.moreRequirementsOmitted).toBe(false);
    expect(output.assessments[0]!.explanation.length).toBeLessThanOrEqual(MAX_EXPLANATION_CHARS);
    // A guessed category lifts the source-kind check, so no conclusion survives on it.
    expect(output.assessments[0]).toMatchObject({ judgment: "unknown", citations: [], equivalence: null });
  });

  it("keeps the judgment of a requirement whose category was valid", () => {
    const reply = {
      requirements: [req("r1", "Fluent in Dutch", { category: "language", extra: 1 })],
      moreRequirementsOmitted: false,
      assessments: [assess("r1", { judgment: "direct", citations: [{ sourceId: "languages", quote: "Dutch (native)" }] })],
    };
    expect(parseFitModelOutputLenient(reply).output.assessments[0]!.judgment).toBe("direct");
  });

  it("drops what cannot be read instead of guessing a judgment", () => {
    const reply = {
      requirements: [req("r1", "Fluent in Dutch"), { key: "r2" }, "nonsense", req("r1", "duplicate key")],
      moreRequirementsOmitted: false,
      assessments: [
        assess("r1", {
          judgment: "met",
          citations: [],
        }),
        assess("r9"),
      ],
    };
    const { output, salvage } = parseFitModelOutputLenient(reply);
    expect(output.requirements.map((r) => r.key)).toEqual(["r1"]);
    expect(output.assessments).toEqual([]);
    expect(salvage!.dropped).toBe(5);
    // An unread assessment reads as not assessed: unknown, never met.
    expect(validate(output).assessments[0]).toMatchObject({ judgment: "unknown", flags: ["not_assessed"] });
  });

  it("keeps only the first citations up to the cap and requirements up to the cap", () => {
    const many = Array.from({ length: MAX_MODEL_REQUIREMENTS + 2 }, (_, i) => req(`r${i + 1}`, "Fluent in Dutch"));
    const citation = { sourceId: "languages", quote: "Dutch (native)" };
    const reply = {
      requirements: many,
      moreRequirementsOmitted: false,
      assessments: [assess("r1", { judgment: "direct", citations: [citation, citation, citation, citation, { sourceId: 3 }] })],
    };
    const { output } = parseFitModelOutputLenient(reply);
    expect(output.requirements).toHaveLength(MAX_MODEL_REQUIREMENTS);
    expect(output.moreRequirementsOmitted).toBe(true);
    expect(output.assessments[0]!.citations).toHaveLength(MAX_CITATIONS);
  });

  it("throws when nothing usable is left", () => {
    expect(() => parseFitModelOutputLenient(null)).toThrow();
    expect(() => parseFitModelOutputLenient({ requirements: "r1" })).toThrow();
    expect(() => parseFitModelOutputLenient({ requirements: [{ key: "r1" }], assessments: [] })).toThrow(/no usable requirement/);
  });
});
