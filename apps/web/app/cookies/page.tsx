import type { Metadata } from "next";
import { cookies } from "next/headers";
import { cookiePolicy } from "@asafarim/gdpr-be/documents";
import { resolveLocaleFromCookie } from "@asafarim/shared-i18n/server";
import { LegalDocument } from "../../components/LegalDocument";
import { gdpr, legalLanguage } from "../../content/gdpr";

export const metadata: Metadata = {
  title: "Cookies",
  description: "Which cookies asafarim.com uses, why, and for how long.",
  alternates: { canonical: "/cookies" },
};

export default async function Page() {
  const locale = resolveLocaleFromCookie((await cookies()).toString());
  return <LegalDocument document={cookiePolicy(gdpr, legalLanguage(locale))} />;
}
