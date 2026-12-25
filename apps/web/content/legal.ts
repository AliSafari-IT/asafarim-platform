/**
 * Terms of use, and the note that all legal pages still await professional
 * review. The privacy notice and cookie policy come from ./gdpr.ts.
 */

export interface LegalSection {
  title: string;
  body: string;
}

export const legalDisclaimer =
  "This page provides general information about how the ASafariM Platform handles data. It is not final legal text and will receive professional review before being relied upon.";

/** When you change these terms, also update TERMS_VERSION in packages/auth/src/legal.ts. */
export const termsSections: LegalSection[] = [
  {
    title: "About these terms",
    body: "These terms cover the use of the public ASafariM Digital website and, where applicable, accounts on the ASafariM Platform (Hub and related apps).",
  },
  {
    title: "Use of the website",
    body: "The website's content — text, project descriptions, and case studies — is provided for information. You may not misuse the site, attempt to gain unauthorized access, or disrupt its operation.",
  },
  {
    title: "Accounts",
    body: "Hub accounts are personal. You are responsible for keeping your credentials safe and for activity under your account. Accounts that abuse the platform may be deactivated.",
  },
  {
    title: "Content and ownership",
    body: "Unless stated otherwise, the software, design, and content of the platform belong to ASafariM Digital. Open-source packages are licensed under their respective licenses as published.",
  },
  {
    title: "AI Workbench tools",
    body: "AI tool results are drafts produced by software and can be wrong, incomplete, or out of date. Review them before you rely on them; they are not professional advice and don't show that anything was tested, scheduled, or verified. Live runs are limited per visitor and per day, and tools can be paused at any time. Don't submit content you don't have the right to share or that contains secrets or other people's personal data.",
  },
  {
    title: "No warranties",
    body: "Public demos and experiments are provided as-is, without warranty of availability or fitness for a particular purpose.",
  },
  {
    title: "Contact",
    body: "Questions about these terms can be sent to contact@asafarim.com.",
  },
];
