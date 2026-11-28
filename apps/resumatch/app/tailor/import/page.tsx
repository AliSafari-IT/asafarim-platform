import type { Metadata } from "next";
import { Alert, PageHeader } from "@asafarim/ui";
import { getTranslator } from "../../../lib/i18n-server";
import { getCurrentWorkspace } from "../../../lib/workspace";
import { ImportFromBrowser } from "./ImportFromBrowser";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("resumatch.browserImport.metaTitle") };
}
export const dynamic = "force-dynamic";

/**
 * Opened by the "Send to ResuMatch" bookmarklet on a job page (it receives
 * the page and sends the candidate on to Tailor), or directly, where it
 * explains how to add the bookmarklet. See lib/tailoring/browserImport.ts.
 */
export default async function ImportPage() {
  const { t } = await getTranslator();
  const workspace = await getCurrentWorkspace();
  if (!workspace) {
    return (
      <>
        <PageHeader kicker={t("resumatch.inactive.kicker")} title={t("resumatch.inactive.title")} />
        <Alert tone="warning">
          <strong>{t("resumatch.inactive.strong")}</strong> {t("resumatch.inactive.body")}
        </Alert>
      </>
    );
  }
  return (
    <div className="rx">
      <ImportFromBrowser />
    </div>
  );
}
