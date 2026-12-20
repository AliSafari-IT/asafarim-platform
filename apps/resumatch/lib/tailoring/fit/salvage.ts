import {
  FIT_CATEGORIES,
  FIT_JUDGMENTS,
  FIT_PRIORITIES,
  MAX_CITATIONS,
  MAX_EXPLANATION_CHARS,
  MAX_MODEL_REQUIREMENTS,
  MAX_QUOTE_CHARS,
  fitModelOutputSchema,
  type FitCategory,
  type FitJudgment,
  type FitModelOutput,
  type FitPriority,
} from "./contract";

/**
 * Reads a job fit reply item by item instead of all or nothing.
 *
 * The strict schema (contract.ts) rejects the whole reply when one field
 * is off: a single quote over 300 characters, a fourth citation, an
 * unknown category or an extra field. The candidate then got the basic
 * keyword check for every requirement, though the rest of the reply was
 * usable. Here each item is repaired or dropped on its own, and the
 * result still goes through validate.ts, which checks every quote,
 * citation and judgment against the server's inputs. So a repair can only
 * make the reply say less, never claim more:
 *
 * - A quote over the cap is cut: a prefix of a quote that is in the
 *   posting (or a source) is still in it, and validation checks that.
 * - An unknown priority becomes "unclear", a non-boolean "essential"
 *   false: the most cautious reading.
 * - An unknown category becomes "other", and that requirement's
 *   assessment becomes "unknown": "other" accepts any source kind, so a
 *   credential or degree could otherwise be "met" from a skills line.
 * - An assessment with an unknown judgment is dropped: its requirement
 *   shows as not assessed (unknown), never as met.
 * - Extra citations past the cap, and malformed ones, are dropped.
 *
 * `null` when there is nothing to salvage (not an object, no usable
 * requirement).
 */

export interface FitSalvageReport {
  /** Items (requirements, assessments, citations) dropped. */
  dropped: number;
  /** Fields cut or replaced by a cautious default. */
  repaired: number;
  /** Where the strict schema failed, as paths only (no reply text). */
  paths: string[];
}

export type FitParseResult = { output: FitModelOutput; salvage: FitSalvageReport | null };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Cut to `max` characters, at the last word boundary when there is one
 *  close by, so the kept text is still a prefix of the original. */
function cut(value: string, max: number): string {
  if (value.length <= max) return value;
  const head = value.slice(0, max);
  const space = head.lastIndexOf(" ");
  return (space > max * 0.6 ? head.slice(0, space) : head).trimEnd();
}

function oneOf<T extends string>(allowed: readonly T[], value: unknown): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

export function salvageFitModelOutput(input: unknown, paths: string[] = []): { output: FitModelOutput; report: FitSalvageReport } | null {
  if (!isObject(input) || !Array.isArray(input.requirements)) return null;
  let dropped = 0;
  let repaired = 0;

  const requirements: FitModelOutput["requirements"] = [];
  const keys = new Set<string>();
  /** Requirements whose category was replaced: no conclusion on them. */
  const guessedCategory = new Set<string>();
  for (const raw of input.requirements) {
    const key = isObject(raw) ? text(raw.key) : null;
    const quote = isObject(raw) ? text(raw.quote) : null;
    if (!isObject(raw) || !key || key.length > 12 || keys.has(key) || !quote) {
      dropped += 1;
      continue;
    }
    if (requirements.length >= MAX_MODEL_REQUIREMENTS) {
      dropped += 1;
      continue;
    }
    const priority = oneOf<FitPriority>(FIT_PRIORITIES, raw.priority);
    const category = oneOf<FitCategory>(FIT_CATEGORIES, raw.category);
    const anyOf = text(raw.anyOf);
    if (quote.length > MAX_QUOTE_CHARS) repaired += 1;
    if (!priority) repaired += 1;
    if (!category) {
      repaired += 1;
      guessedCategory.add(key);
    }
    if (typeof raw.essential !== "boolean") repaired += 1;
    if (raw.anyOf != null && (!anyOf || anyOf.length > 12)) repaired += 1;
    keys.add(key);
    requirements.push({
      key,
      quote: cut(quote, MAX_QUOTE_CHARS),
      priority: priority ?? "unclear",
      category: category ?? "other",
      essential: raw.essential === true,
      anyOf: anyOf && anyOf.length <= 12 ? anyOf : null,
    });
  }
  if (requirements.length === 0) return null;
  const tooMany = input.requirements.length > MAX_MODEL_REQUIREMENTS;

  const assessments: FitModelOutput["assessments"] = [];
  const assessed = new Set<string>();
  for (const raw of Array.isArray(input.assessments) ? input.assessments : []) {
    const key = isObject(raw) ? text(raw.key) : null;
    const judgment = isObject(raw) ? oneOf<FitJudgment>(FIT_JUDGMENTS, raw.judgment) : null;
    if (!isObject(raw) || !key || !keys.has(key) || assessed.has(key) || !judgment) {
      dropped += 1;
      continue;
    }
    const citations: FitModelOutput["assessments"][number]["citations"] = [];
    for (const c of Array.isArray(raw.citations) ? raw.citations : []) {
      const sourceId = isObject(c) ? text(c.sourceId) : null;
      const quote = isObject(c) ? text(c.quote) : null;
      if (!sourceId || sourceId.length > 80 || !quote || citations.length >= MAX_CITATIONS) {
        dropped += 1;
        continue;
      }
      if (quote.length > MAX_QUOTE_CHARS) repaired += 1;
      citations.push({ sourceId, quote: cut(quote, MAX_QUOTE_CHARS) });
    }
    const explanation = text(raw.explanation) ?? "";
    if (explanation.length === 0 || explanation.length > MAX_EXPLANATION_CHARS) repaired += 1;
    let equivalence: FitModelOutput["assessments"][number]["equivalence"] = null;
    if (isObject(raw.equivalence)) {
      const jobTerm = text(raw.equivalence.jobTerm);
      const profileTerm = text(raw.equivalence.profileTerm);
      if (jobTerm && profileTerm && jobTerm.length <= 80 && profileTerm.length <= 80) equivalence = { jobTerm, profileTerm };
      else repaired += 1;
    }
    assessed.add(key);
    if (guessedCategory.has(key) && judgment !== "unknown") repaired += 1;
    const concluded = !guessedCategory.has(key);
    assessments.push({
      key,
      judgment: concluded ? judgment : "unknown",
      citations: concluded ? citations : [],
      explanation: explanation.length > MAX_EXPLANATION_CHARS ? `${cut(explanation, MAX_EXPLANATION_CHARS - 1)}…` : explanation,
      equivalence: concluded ? equivalence : null,
    });
  }

  return {
    output: { requirements, moreRequirementsOmitted: input.moreRequirementsOmitted === true || tooMany, assessments },
    report: { dropped, repaired, paths: paths.slice(0, 20) },
  };
}

/**
 * The strict schema first; when it fails, the item-by-item salvage. Throws
 * only when nothing usable is left.
 */
export function parseFitModelOutputLenient(input: unknown): FitParseResult {
  const strict = fitModelOutputSchema.safeParse(input);
  if (strict.success) return { output: strict.data, salvage: null };
  const paths = [...new Set(strict.error.issues.map((issue) => issue.path.map((p) => (typeof p === "number" ? "#" : String(p))).join(".") || "(root)"))];
  const salvaged = salvageFitModelOutput(input, paths);
  if (!salvaged) throw new Error(`job fit reply has no usable requirement (${paths.slice(0, 5).join(", ")})`);
  return { output: salvaged.output, salvage: salvaged.report };
}
