import { log } from "../../observability/logger";
import type { CandidateProfileContent } from "../../profile/contract";

/**
 * A lightweight post-check on AI-written experience highlights (issue
 * #420). The prompt (prompts.ts) already instructs the model to ground
 * every "summary" only in that role's own bullet points — this is the
 * second, structural half of that guarantee, the same two-locks pattern
 * `schema.ts`'s doc comment describes for protected attributes: a prompt
 * rule is advisory, a check over the actual output is not.
 *
 * **What it checks, and why not more.** There is no separate "raw bullets"
 * field to compare a summary against — the model returns one prose
 * `summary` per role, not a quoted source. Word-for-word overlap would
 * also be the wrong bar: legitimate rewording changes verbs and
 * connectors constantly ("built" -> "developed"), so a strict overlap
 * ratio would reject well-grounded, honestly reworded summaries as often
 * as it catches fabricated ones.
 *
 * Instead this targets exactly the tokens where fabrication actually
 * matters: capitalized words (technology names, product names, employer
 * names) and numbers/percentages (metrics). Every such "notable token" in
 * a summary must appear, case-insensitively, somewhere in the CV's own
 * source text — the same text the model was given. A summary with even
 * one ungrounded notable token is dropped entirely (set to `null`, never
 * partially edited) rather than trusted, matching the "never guessed"
 * conservatism this codebase already applies to fields like a
 * certification's `expiresOn`.
 */

const NOTABLE_TOKEN = /[A-Z][A-Za-z0-9+.#]*|\d+(?:\.\d+)?%?/g;

function notableTokens(text: string): string[] {
  return text.match(NOTABLE_TOKEN) ?? [];
}

/** Start of the string, or right after a sentence terminator / newline / spaced dash. */
const SENTENCE_START = /(?:^|[.!?\n]\s*|\s[-–—]\s)$/;

/**
 * A token whose SHAPE says "technology or product name" independent of
 * capitalization: contains a digit, a `+`/`#`, an interior dot ("Node.js",
 * "ASP.NET"), an interior capital ("PostgreSQL", "TypeScript", "iOS"), or
 * is an ALL-CAPS acronym ("AWS", "SQL"). An ordinary Title Case word
 * ("Engineer") has none of these.
 */
const DISTINCTIVE_SHAPE = /\d|[+#]|.\.[A-Za-z]|[a-z][A-Z]|^[A-Z]{2,}$/;

export type ProseGroundingMode = "prose" | "headline";

/**
 * Count the notable tokens in top-level prose that are not traceable to
 * the source text. `mode` picks which tokens count as a fabrication signal
 * — the judgement call in issue #522, which asked for the identical bar
 * `groundExperienceSummaries` uses and could not have it as-is:
 *
 * - **`"prose"` (`summary`)**: every number/percentage, and every
 *   capitalized word that is NOT at the start of a sentence. Sentence
 *   openers ("Experienced…", "Results-driven…") are generic words that
 *   rarely appear in a CV verbatim; counting them would drop nearly every
 *   honest AI-written summary. A capital mid-sentence is a real
 *   proper-noun signal (technology, product, employer).
 * - **`"headline"` (`headline`)**: every number, and every token with a
 *   distinctive technology *shape* (see `DISTINCTIVE_SHAPE`). A headline is
 *   Title Case — "Senior Backend Engineer · React" capitalizes every
 *   word — so capitalization tells us nothing there, and treating a `·` or
 *   `|` as a fragment start (which an earlier draft did) exempted the
 *   entries after it, i.e. exactly where a fabricated skill would sit.
 *   Known gap, accepted: a fabricated tech name with no distinctive shape
 *   ("Terraform") is indistinguishable from an ordinary Title Case word
 *   and is not caught in a headline; the same claim in `summary` is.
 *
 * Trailing dots are stripped so "React." at a sentence end is checked as
 * "React" — otherwise a grounded word would only match if the source
 * happened to punctuate it identically.
 *
 * Exported for the cover-letter check (issue #529), which applies the same
 * bar to letter prose rather than keeping a diverging copy. `sourceLower`
 * must already be lower-cased.
 */
export function ungroundedProseTokenCount(text: string, sourceLower: string, mode: ProseGroundingMode): number {
  return ungroundedProseTokens(text, sourceLower, mode).length;
}

/** One notable token the source does not back, with its position in the
 *  text (#964: the review highlights exactly this). */
export interface UngroundedToken {
  /** The token without trailing dots. */
  token: string;
  index: number;
  isNumber: boolean;
}

/**
 * The same check as `ungroundedProseTokenCount`, returning each ungrounded
 * token and where it is. `allowed`, when given, exempts a non-number token
 * (lower-cased, trailing dots stripped) the way a masked name is exempt.
 */
export function ungroundedProseTokens(
  text: string,
  sourceLower: string,
  mode: ProseGroundingMode,
  allowed?: (tokenLower: string) => boolean,
): UngroundedToken[] {
  const found: UngroundedToken[] = [];
  for (const match of text.matchAll(NOTABLE_TOKEN)) {
    const token = match[0].replace(/\.+$/, "");
    if (token.length === 0) continue;
    const isNumber = /^\d/.test(token);
    if (!isNumber) {
      if (mode === "headline") {
        if (!DISTINCTIVE_SHAPE.test(token)) continue;
      } else if (SENTENCE_START.test(text.slice(0, match.index))) {
        continue;
      }
      if (allowed?.(token.toLowerCase())) continue;
    }
    const grounded = isNumber ? containsWholeNumber(sourceLower, token) : sourceLower.includes(token.toLowerCase());
    if (!grounded) found.push({ token, index: match.index ?? 0, isNumber });
  }
  return found;
}

/**
 * A number must match a whole number in the source: "5%" must not pass
 * because the source says "15%", nor "2.5" because it says "12.5" (#855
 * review). A following "%" or unit is fine ("40" matches "40%").
 */
function containsWholeNumber(sourceLower: string, token: string): boolean {
  const escaped = token.replace(/[.%]/g, (c) => `\\${c}`);
  return new RegExp(`(?<![\\d.])${escaped}(?!\\.?\\d)`).test(sourceLower);
}

/**
 * Drop the top-level `headline` and/or `summary` when they mention a
 * number or a mid-sentence proper noun not traceable back to the source CV
 * text (issue #522). Same conservatism as `groundExperienceSummaries`: the
 * whole field goes to `null`, never a partial edit, and nothing is ever
 * added or rewritten. Every other field is returned unchanged.
 */
export function groundHeadlineAndSummary(
  content: CandidateProfileContent,
  sourceText: string,
): CandidateProfileContent {
  if (!content.headline && !content.summary) return content;

  const sourceLower = sourceText.toLowerCase();
  const next = { ...content };

  for (const field of ["headline", "summary"] as const) {
    const value = content[field];
    if (!value) continue;
    const ungrounded = ungroundedProseTokenCount(value, sourceLower, field === "headline" ? "headline" : "prose");
    if (ungrounded > 0) {
      log.warn("extraction.ai.prose_ungrounded", {
        // Field name and count only — the text itself is CV-derived content.
        field,
        count: ungrounded,
      });
      next[field] = null;
    }
  }

  return next;
}

/**
 * Drop any experience `summary` that mentions a capitalized word or a
 * number not traceable back to the source CV text. Every other field is
 * returned unchanged — this only ever removes a highlight, never rewrites
 * or adds one.
 */
export function groundExperienceSummaries(
  content: CandidateProfileContent,
  sourceText: string,
): CandidateProfileContent {
  if (!content.experience.some((entry) => entry.summary)) return content;

  const sourceLower = sourceText.toLowerCase();

  const experience = content.experience.map((entry) => {
    if (!entry.summary) return entry;

    const ungrounded = notableTokens(entry.summary).filter((token) => !sourceLower.includes(token.toLowerCase()));

    if (ungrounded.length > 0) {
      log.warn("extraction.ai.highlight_ungrounded", {
        // The tokens themselves are CV-derived content and never logged —
        // only the count, same discipline as the extractor's own
        // "length only" logging elsewhere.
        count: ungrounded.length,
      });
      return { ...entry, summary: null };
    }

    return entry;
  });

  return { ...content, experience };
}

/** Letters and digits only, so line breaks, hyphenation and typographic
 *  quotes in a PDF never make an honest copy look invented. */
function squash(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

const MONTH_LOCALES = ["en", "nl", "fr", "de"];

/** How a CV may write each month: long and short names in four languages. */
const MONTH_NAMES = Array.from({ length: 12 }, (_, month) => {
  const names = MONTH_LOCALES.flatMap((locale) =>
    (["long", "short"] as const).map((style) =>
      new Intl.DateTimeFormat(locale, { month: style, timeZone: "UTC" })
        .format(new Date(Date.UTC(2020, month, 1)))
        .toLowerCase()
        .replace(/\.$/, ""),
    ),
  );
  return [...new Set(names)].join("|");
});

/** A date as far as the CV states it: a month it does not give is cut off,
 *  and a year it does not give empties the field. */
function groundedDate(value: string | null, sourceLower: string): string | null {
  if (!value) return null;
  const year = value.slice(0, 4);
  if (!containsWholeNumber(sourceLower, year)) return null;
  const month = Number(value.slice(5, 7));
  if (!month) return year;
  const names = MONTH_NAMES[month - 1];
  const stated = new RegExp(
    `(?<!\\d)0?${month}\\s?[/.-]\\s?${year}(?!\\d)|(?<!\\d)${year}\\s?[/.-]\\s?0?${month}(?!\\d)` +
      `|(?<!\\p{L})(?:${names})(?!\\p{L})[^\\p{L}\\n]{0,8}${year}(?!\\d)|(?<!\\d)${year}[\\s,(]{1,3}(?:${names})(?!\\p{L})`,
    "u",
  );
  return stated.test(sourceLower) ? value : year;
}

const PEER_REVIEW =
  /peer[\s-]*review|refereed|collegiaal getoetst|(?:comit[ée]|évalué\w*) (?:de lecture|par (?:les|des) pairs)|begutachtet|referiert/i;

/** A short line that introduces others: no digits, no closing punctuation. */
function looksLikeHeading(line: string): boolean {
  const text = line.trim();
  return text.length >= 4 && text.length <= 60 && /^\p{Lu}/u.test(text) && !/\d|[.,;]$/.test(text);
}

/**
 * Whether the CV calls this reference peer-reviewed: in the reference itself
 * or in the heading right above its list. "Code review" elsewhere, or another
 * list's heading, says nothing about it.
 */
function statedPeerReviewed(title: string, sourceText: string): boolean {
  // A title may be broken over lines, so any separators may sit between its words.
  const words = title.normalize("NFC").match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length === 0) return false;
  const match = new RegExp(words.join("[^\\p{L}\\p{N}]+"), "iu").exec(sourceText.normalize("NFC"));
  if (!match) return false;
  const text = sourceText.normalize("NFC");
  const above = text.slice(0, match.index).split("\n");
  const sameLine = above.pop() ?? "";
  // The rest of this reference: up to a blank line, a new list item, a new
  // "(year)" reference or a heading.
  const below: string[] = [];
  for (const [index, line] of text.slice(match.index + match[0].length).split("\n").entries()) {
    if (index > 0 && (!line.trim() || index > 3 || /^\s*(?:[-*•·▪]|\[?\d{1,3}[\].)])\s/.test(line))) break;
    if (index > 0 && (looksLikeHeading(line) || /\((?:19|20)\d{2}[a-z]?\)/.test(line))) break;
    below.push(line);
  }
  if (PEER_REVIEW.test(`${sameLine} ${below.join(" ")}`)) return true;
  const heading = above.reverse().find(looksLikeHeading);
  return heading !== undefined && PEER_REVIEW.test(heading);
}

/**
 * Keep only publications and research activities whose title is in the CV.
 * An invented reference is the worst thing this extraction could add to an
 * academic CV, so a title that cannot be found drops the entry, and any
 * other field that cannot be found is emptied. Nothing is rewritten.
 */
export function groundResearch(content: CandidateProfileContent, sourceText: string): CandidateProfileContent {
  if (content.publications.length === 0 && content.research.length === 0) return content;
  const source = squash(sourceText);
  const sourceLower = sourceText.toLowerCase();
  const isIn = (value: string) => {
    const key = squash(value);
    return key.length > 0 && source.includes(key);
  };
  const kept = (value: string | null) => (value && isIn(value) ? value : null);
  const dated = (value: string | null) => groundedDate(value, sourceLower);

  const publications = content.publications
    .filter((entry) => isIn(entry.title))
    .map((entry) => ({
      ...entry,
      authors: kept(entry.authors),
      venue: kept(entry.venue),
      publishedOn: dated(entry.publishedOn),
      doi: kept(entry.doi),
      url: kept(entry.url),
      peerReviewed: entry.peerReviewed && statedPeerReviewed(entry.title, sourceText),
    }));
  const research = content.research
    .filter((entry) => isIn(entry.title))
    .map((entry) => ({
      ...entry,
      organization: kept(entry.organization),
      startedOn: dated(entry.startedOn),
      endedOn: dated(entry.endedOn),
      url: kept(entry.url),
      description:
        entry.description && ungroundedProseTokenCount(entry.description, sourceLower, "prose") === 0
          ? entry.description
          : null,
    }));

  const dropped = content.publications.length - publications.length + (content.research.length - research.length);
  if (dropped > 0) log.warn("extraction.ai.research_ungrounded", { count: dropped });
  return { ...content, publications, research };
}
