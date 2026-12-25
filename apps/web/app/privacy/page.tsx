import type { Metadata } from "next";
import { cookies } from "next/headers";
import { privacyNotice } from "@asafarim/gdpr-be/documents";
import { resolveLocaleFromCookie } from "@asafarim/shared-i18n/server";
import { LegalDocument } from "../../components/LegalDocument";
import { gdpr, legalLanguage } from "../../content/gdpr";

export const metadata: Metadata = {
  title: "Privacy",
  description: "How ASafariM Digital and the ASafariM Platform handle personal data, and your rights under the GDPR.",
  alternates: { canonical: "/privacy" },
};

export default async function Page() {
  const locale = resolveLocaleFromCookie((await cookies()).toString());
  return <LegalDocument document={privacyNotice(gdpr, legalLanguage(locale))} />;
}
