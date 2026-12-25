import { toHtml, type GdprDocument } from "@asafarim/gdpr-be/documents";
import { Alert } from "@asafarim/ui";
import { legalDisclaimer } from "../content/legal";

/** A document made by @asafarim/gdpr-be from content/gdpr.ts. `toHtml` escapes every text in it. */
export function LegalDocument({ document }: { document: GdprDocument }) {
  return (
    <>
      <div lang="en">
        <Alert tone="info">{legalDisclaimer}</Alert>
      </div>
      {/* eslint-disable-next-line react/no-danger */}
      <div className="web-legal" dangerouslySetInnerHTML={{ __html: toHtml(document) }} />
    </>
  );
}
