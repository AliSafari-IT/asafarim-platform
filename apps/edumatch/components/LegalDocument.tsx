import type { ReactNode } from "react";
import { toHtml, type GdprDocument } from "@asafarim/gdpr-be/documents";
import { legalDisclaimer } from "@/content/gdpr";

/** A document made by @asafarim/gdpr-be from content/gdpr.ts. `toHtml` escapes every text in it. */
export function LegalDocument({ document, children }: { document: GdprDocument; children?: ReactNode }) {
  return (
    <div lang={document.language} className="edu-legal">
      <p className="edu-legal-note">{legalDisclaimer[document.language]}</p>
      {children}
      {/* eslint-disable-next-line react/no-danger */}
      <div dangerouslySetInnerHTML={{ __html: toHtml(document) }} />
    </div>
  );
}
