import type { PublicationEntry, PublicationType, ResearchEntry } from "./contract";

/**
 * Publications and research activities: what the profile form, the CV (print
 * and DOCX) and the prompt text share. Pure functions over what the candidate
 * confirmed; nothing here adds or completes a fact.
 */

const DOI_RESOLVER = /^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i;

/** What a candidate pastes for a DOI ("https://doi.org/10.1/x", "doi:10.1/x")
 *  as the bare DOI the contract stores. A link's escapes are decoded, since
 *  publicationHref encodes them again; a bare DOI keeps its percent signs.
 *  Closing punctuation goes: it nearly always comes from the sentence a DOI
 *  was copied out of, and hardly any real DOI ends in it. */
export function normalizeDoi(value: string): string {
  const typed = value.trim();
  let doi = typed.replace(DOI_RESOLVER, "").replace(/^doi:\s*/i, "");
  if (DOI_RESOLVER.test(typed)) {
    try {
      doi = decodeURIComponent(doi);
    } catch {
      // Not valid escapes: keep it as typed.
    }
  }
  return doi.replace(/[.,;]+$/, "");
}

/** Where a publication's link goes: its DOI when it has one, else its URL. */
export function publicationHref(entry: Pick<PublicationEntry, "doi" | "url">): string | null {
  if (entry.doi) return `https://doi.org/${encodeURI(entry.doi).replace(/[?#]/g, encodeURIComponent)}`;
  return entry.url;
}

/** Group order on a CV: peer-reviewed work first, as academic CVs list it. */
const TYPE_ORDER: PublicationType[] = [
  "journal_article",
  "conference_paper",
  "book",
  "book_chapter",
  "thesis",
  "preprint",
  "report",
  "poster",
  "dataset",
  "software",
  "other",
];

/** Newest first. An undated entry goes last; ties keep the typed order. */
function byDateDesc(a: { publishedOn: string | null }, b: { publishedOn: string | null }): number {
  return (b.publishedOn ?? "").localeCompare(a.publishedOn ?? "");
}

export interface PublicationGroup {
  type: PublicationType;
  entries: PublicationEntry[];
}

/** Publications grouped by type in CV order, newest first in each group. */
export function groupPublications(entries: PublicationEntry[]): PublicationGroup[] {
  return TYPE_ORDER.map((type) => ({
    type,
    entries: entries.filter((entry) => entry.type === type).sort(byDateDesc),
  })).filter((group) => group.entries.length > 0);
}

/** `text` closed with one full stop, unless it already ends in punctuation. */
function sentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/**
 * One reference in reading order: "Authors (2021). " + title + " Venue."
 * Without authors the title leads and the year follows it, as APA does.
 * The title is separate so a template can emphasise it.
 */
export function citationParts(entry: PublicationEntry): { lead: string; title: string; tail: string } {
  const year = entry.publishedOn?.slice(0, 4) ?? null;
  const venue = entry.venue ? ` ${sentence(entry.venue)}` : "";
  if (!entry.authors) {
    return year
      ? { lead: "", title: entry.title, tail: ` (${year}).${venue}` }
      : { lead: "", title: sentence(entry.title), tail: venue };
  }
  const lead = year ? `${entry.authors} (${year}). ` : `${sentence(entry.authors)} `;
  return { lead, title: sentence(entry.title), tail: venue };
}

/** Content without its research sections, for a CV that hides them. */
export function applyResearchVisibility<T extends { publications: PublicationEntry[]; research: ResearchEntry[] }>(
  content: T,
  showResearch: boolean | null,
): T {
  return showResearch === false ? { ...content, publications: [], research: [] } : content;
}
