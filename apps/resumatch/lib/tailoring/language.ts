import type { SkillCategory } from "../profile/skillCategories";
import type { PublicationType, ResearchKind } from "../profile/contract";

/**
 * Output language for tailored documents (#641, and #642 for cover
 * letters). A closed choice — the four languages the Belgium-locked
 * language bar offers (#640) — never free text, so it adds no prompt-
 * injection surface (the same pattern as cover-letter tone/length, #455).
 *
 * Only generated prose (headline, summary, experience bullets) is written
 * in the chosen language. Facts copied from the profile in code — employer,
 * job title, dates, education, certifications — and skill names stay
 * verbatim; section headings and other fixed labels are localised by the
 * templates below, not by the model.
 */
export const OUTPUT_LANGUAGES = ["en", "nl", "fr", "de"] as const;
export type OutputLanguage = (typeof OUTPUT_LANGUAGES)[number];

export function isOutputLanguage(value: unknown): value is OutputLanguage {
  return typeof value === "string" && (OUTPUT_LANGUAGES as readonly string[]).includes(value);
}

/** The page locale's base language if it's one we write in, else English
 *  (`nl-BE` → `nl`, `lb-LU` → `en`). */
export function outputLanguageFromLocale(locale: string | null | undefined): OutputLanguage {
  const base = (locale ?? "").toLowerCase().split("-")[0];
  return isOutputLanguage(base) ? base : "en";
}

/** English names used inside the (English-language) system prompt. */
export const PROMPT_LANGUAGE_NAMES: Record<OutputLanguage, string> = {
  en: "English",
  nl: "Dutch",
  fr: "French",
  de: "German",
};

/** Names shown to the candidate, in their own language. */
export const LANGUAGE_LABELS: Record<OutputLanguage, string> = {
  en: "English",
  nl: "Nederlands",
  fr: "Français",
  de: "Deutsch",
};

export interface TemplateLabels {
  summary: string;
  skills: string;
  experience: string;
  education: string;
  certifications: string;
  languages: string;
  publications: string;
  research: string;
  peerReviewed: string;
  publicationTypes: Record<PublicationType, string>;
  researchKinds: Record<ResearchKind, string>;
  products: string;
  /** Alt text for the CV photo: "Photo of <name>", or "Photo" with no name. */
  photo: string;
  photoOf: string;
  present: string;
  proficiency: Record<"basic" | "conversational" | "professional" | "native", string>;
  skillCategories: Record<SkillCategory, string>;
}

const LABELS: Record<OutputLanguage, TemplateLabels> = {
  en: {
    summary: "Summary",
    skills: "Skills",
    experience: "Experience",
    education: "Education",
    certifications: "Certifications",
    languages: "Languages",
    publications: "Publications",
    research: "Research & academic activities",
    peerReviewed: "peer-reviewed",
    publicationTypes: {
      journal_article: "Journal articles",
      conference_paper: "Conference papers",
      book: "Books",
      book_chapter: "Book chapters",
      thesis: "Theses",
      preprint: "Preprints",
      report: "Reports",
      poster: "Posters",
      dataset: "Datasets",
      software: "Research software",
      other: "Other publications",
    },
    researchKinds: {
      project: "Project",
      grant: "Grant",
      teaching: "Teaching",
      supervision: "Supervision",
      talk: "Talk",
      award: "Award",
      peer_review: "Peer review",
      membership: "Membership",
      other: "Activity",
    },
    products: "Projects & products",
    photo: "Photo",
    photoOf: "Photo of",
    present: "Present",
    proficiency: { basic: "Basic", conversational: "Conversational", professional: "Professional", native: "Native" },
    skillCategories: {
      "Languages & Frameworks": "Languages & Frameworks",
      "Frontend Development": "Frontend Development",
      "Backend & APIs": "Backend & APIs",
      Databases: "Databases",
      "Cloud & DevOps": "Cloud & DevOps",
      "Version Control": "Version Control",
      "Testing & QA": "Testing & QA",
      "Tools & IDEs": "Tools & IDEs",
      "Data & Analytics": "Data & Analytics",
      "AI & Machine Learning": "AI & Machine Learning",
      "Project & Process": "Project & Process",
      Other: "Other",
    },
  },
  nl: {
    summary: "Profiel",
    skills: "Vaardigheden",
    experience: "Werkervaring",
    education: "Opleiding",
    certifications: "Certificaten",
    languages: "Talen",
    publications: "Publicaties",
    research: "Onderzoek & academische activiteiten",
    peerReviewed: "peerreviewed",
    publicationTypes: {
      journal_article: "Tijdschriftartikelen",
      conference_paper: "Conferentiepapers",
      book: "Boeken",
      book_chapter: "Boekhoofdstukken",
      thesis: "Proefschriften & scripties",
      preprint: "Preprints",
      report: "Rapporten",
      poster: "Posters",
      dataset: "Datasets",
      software: "Onderzoekssoftware",
      other: "Andere publicaties",
    },
    researchKinds: {
      project: "Project",
      grant: "Beurs",
      teaching: "Onderwijs",
      supervision: "Begeleiding",
      talk: "Lezing",
      award: "Prijs",
      peer_review: "Peerreview",
      membership: "Lidmaatschap",
      other: "Activiteit",
    },
    products: "Projecten & producten",
    photo: "Foto",
    photoOf: "Foto van",
    present: "heden",
    proficiency: { basic: "Basis", conversational: "Gevorderd", professional: "Professioneel", native: "Moedertaal" },
    skillCategories: {
      "Languages & Frameworks": "Talen & frameworks",
      "Frontend Development": "Frontendontwikkeling",
      "Backend & APIs": "Backend & API's",
      Databases: "Databases",
      "Cloud & DevOps": "Cloud & DevOps",
      "Version Control": "Versiebeheer",
      "Testing & QA": "Testen & QA",
      "Tools & IDEs": "Tools & IDE's",
      "Data & Analytics": "Data & analyse",
      "AI & Machine Learning": "AI & machine learning",
      "Project & Process": "Project & proces",
      Other: "Overige",
    },
  },
  fr: {
    summary: "Profil",
    skills: "Compétences",
    experience: "Expérience professionnelle",
    education: "Formation",
    certifications: "Certifications",
    languages: "Langues",
    publications: "Publications",
    research: "Recherche & activités académiques",
    peerReviewed: "évalué par les pairs",
    publicationTypes: {
      journal_article: "Articles de revue",
      conference_paper: "Communications de conférence",
      book: "Livres",
      book_chapter: "Chapitres de livre",
      thesis: "Thèses & mémoires",
      preprint: "Prépublications",
      report: "Rapports",
      poster: "Posters",
      dataset: "Jeux de données",
      software: "Logiciels de recherche",
      other: "Autres publications",
    },
    researchKinds: {
      project: "Projet",
      grant: "Financement",
      teaching: "Enseignement",
      supervision: "Encadrement",
      talk: "Conférence",
      award: "Prix",
      peer_review: "Évaluation par les pairs",
      membership: "Affiliation",
      other: "Activité",
    },
    products: "Projets & produits",
    photo: "Photo",
    photoOf: "Photo de",
    present: "aujourd’hui",
    proficiency: { basic: "Notions", conversational: "Intermédiaire", professional: "Professionnel", native: "Langue maternelle" },
    skillCategories: {
      "Languages & Frameworks": "Langages & frameworks",
      "Frontend Development": "Développement frontend",
      "Backend & APIs": "Backend & API",
      Databases: "Bases de données",
      "Cloud & DevOps": "Cloud & DevOps",
      "Version Control": "Gestion de versions",
      "Testing & QA": "Tests & QA",
      "Tools & IDEs": "Outils & IDE",
      "Data & Analytics": "Données & analyse",
      "AI & Machine Learning": "IA & apprentissage automatique",
      "Project & Process": "Projet & méthodes",
      Other: "Autres",
    },
  },
  de: {
    summary: "Profil",
    skills: "Kenntnisse",
    experience: "Berufserfahrung",
    education: "Ausbildung",
    certifications: "Zertifikate",
    languages: "Sprachen",
    publications: "Publikationen",
    research: "Forschung & akademische Tätigkeiten",
    peerReviewed: "peer-reviewed",
    publicationTypes: {
      journal_article: "Zeitschriftenartikel",
      conference_paper: "Konferenzbeiträge",
      book: "Bücher",
      book_chapter: "Buchkapitel",
      thesis: "Abschlussarbeiten & Dissertationen",
      preprint: "Preprints",
      report: "Berichte",
      poster: "Poster",
      dataset: "Datensätze",
      software: "Forschungssoftware",
      other: "Weitere Publikationen",
    },
    researchKinds: {
      project: "Projekt",
      grant: "Förderung",
      teaching: "Lehre",
      supervision: "Betreuung",
      talk: "Vortrag",
      award: "Auszeichnung",
      peer_review: "Peer-Review",
      membership: "Mitgliedschaft",
      other: "Tätigkeit",
    },
    products: "Projekte & Produkte",
    photo: "Foto",
    photoOf: "Foto von",
    present: "heute",
    proficiency: { basic: "Grundkenntnisse", conversational: "Gute Kenntnisse", professional: "Verhandlungssicher", native: "Muttersprache" },
    skillCategories: {
      "Languages & Frameworks": "Sprachen & Frameworks",
      "Frontend Development": "Frontend-Entwicklung",
      "Backend & APIs": "Backend & APIs",
      Databases: "Datenbanken",
      "Cloud & DevOps": "Cloud & DevOps",
      "Version Control": "Versionsverwaltung",
      "Testing & QA": "Testing & QS",
      "Tools & IDEs": "Tools & IDEs",
      "Data & Analytics": "Daten & Analyse",
      "AI & Machine Learning": "KI & maschinelles Lernen",
      "Project & Process": "Projekt & Prozess",
      Other: "Sonstiges",
    },
  },
};

/** Template labels for a stored `outputLanguage`. Null — a CV made before
 *  this existed, or one where no language was applied — keeps English,
 *  exactly as those CVs have always rendered. */
export function templateLabels(language: string | null | undefined): TemplateLabels {
  return LABELS[isOutputLanguage(language) ? language : "en"];
}

/** BCP 47 tag for a document written in each language — Belgian
 *  variants, matching the Belgium-locked language bar (#640). Used for
 *  date formatting and for the DOCX proofing language. */
export const DOCUMENT_LOCALES: Record<OutputLanguage, string> = {
  en: "en-GB",
  nl: "nl-BE",
  fr: "fr-BE",
  de: "de-BE",
};

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

/**
 * A profile date for display. `YYYY-MM` becomes a localised short month
 * ("Mar 2021", "mrt. 2021", "mars 2021", "März 2021") when a language is
 * set; with no language (older CVs) it's returned exactly as stored, so
 * those don't change. Anything else — "2021", free text — is untouched.
 * UTC-pinned so server and client always agree.
 */
export function formatProfileDate(value: string | null, language: string | null | undefined): string | null {
  if (!value || !isOutputLanguage(language)) return value;
  const match = MONTH_PATTERN.exec(value);
  if (!match) return value;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  const locale = DOCUMENT_LOCALES[language];
  return new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

/** "start – end" for an experience entry, localised. */
export function formatSpan(
  startedOn: string | null,
  endedOn: string | null,
  isCurrent: boolean,
  language: string | null | undefined,
): string | null {
  const start = formatProfileDate(startedOn, language);
  const end = isCurrent ? templateLabels(language).present : formatProfileDate(endedOn, language);
  if (!start && !end) return null;
  return [start, end].filter(Boolean).join(" – ");
}

/**
 * The language to record on a saved CV (#641). The requested language only
 * counts when some AI-written prose actually made it in: a degraded run, or
 * a review where the headline, summary and every bullet were declined,
 * leaves the profile's own wording — so nothing was written in the chosen
 * language and the honest answer is null.
 */
export function appliedOutputLanguage(
  requested: string | null | undefined,
  degraded: boolean,
  approved: { headline: string | null; summary: string | null; experienceBullets: string[][] } | null,
): OutputLanguage | null {
  if (degraded || !approved || !isOutputLanguage(requested)) return null;
  const anyProse =
    Boolean(approved.headline?.trim()) ||
    Boolean(approved.summary?.trim()) ||
    approved.experienceBullets.some((bullets) => bullets.some((b) => b.trim()));
  return anyProse ? requested : null;
}

/**
 * Cover-letter conventions per language (#642), used by the cover-letter
 * prompt's OUTPUT LANGUAGE rule. Fixed strings, never candidate text.
 * `neutralGreeting` is the honest salutation when the posting names no
 * recipient; `signOff` is the usual closing formula.
 */
export const COVER_LETTER_CONVENTIONS: Record<OutputLanguage, { neutralGreeting: string; signOff: string }> = {
  en: { neutralGreeting: "Dear Hiring Manager,", signOff: "Sincerely," },
  nl: { neutralGreeting: "Geachte heer/mevrouw,", signOff: "Met vriendelijke groet," },
  fr: {
    neutralGreeting: "Madame, Monsieur,",
    signOff: "Veuillez agréer, Madame, Monsieur, l’expression de mes salutations distinguées.",
  },
  de: { neutralGreeting: "Sehr geehrte Damen und Herren,", signOff: "Mit freundlichen Grüßen" },
};

/**
 * The language to record on a saved cover letter (#642). Unlike the CV
 * there is no partial acceptance: the letter is either the model's draft
 * (possibly edited) in the requested language, or it isn't there at all.
 * A degraded call wrote nothing, so the honest answer is null.
 */
export function appliedCoverLetterLanguage(
  requested: string | null | undefined,
  degraded: boolean,
): OutputLanguage | null {
  if (degraded || !isOutputLanguage(requested)) return null;
  return requested;
}

/** "English (Native) · Dutch (Professional)" for the CV's Languages
 *  section, with the level in the CV's own language. */
export function formatSpokenLanguages(
  entries: { label: string; proficiency: keyof TemplateLabels["proficiency"] | null }[],
  language: string | null | undefined,
  separator = " · ",
): string {
  const labels = templateLabels(language);
  return entries
    .map((entry) => (entry.proficiency ? `${entry.label} (${labels.proficiency[entry.proficiency]})` : entry.label))
    .join(separator);
}
