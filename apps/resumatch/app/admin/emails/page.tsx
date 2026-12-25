import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmailTemplatesAdmin, type UiLocale } from "@asafarim/email-templates/react";
import "@asafarim/email-templates/styles.css";
import { EMAIL_ADMIN_API_BASE, currentEmailAdmin } from "../../../lib/systemEmail/admin";
import { getTranslator } from "../../../lib/i18n-server";

export const metadata: Metadata = { title: "E-mails · ResuMatch", robots: { index: false } };
export const dynamic = "force-dynamic";

const UI_LOCALES: readonly UiLocale[] = ["en", "nl", "fr", "de"];

/**
 * Staff page: the automatic e-mails ResuMatch sends (the welcome mail for
 * now), their words in each language, and whether each is switched on.
 * Platform admins only; anyone else gets a 404 rather than a hint that the
 * page exists.
 */
export default async function EmailsAdminPage() {
  if (!(await currentEmailAdmin())) notFound();
  const { locale } = await getTranslator();
  const uiLocale = UI_LOCALES.find((l) => l === locale) ?? "en";
  return (
    <main className="jm-admin-page">
      <EmailTemplatesAdmin apiBase={EMAIL_ADMIN_API_BASE} uiLocale={uiLocale} />
    </main>
  );
}
