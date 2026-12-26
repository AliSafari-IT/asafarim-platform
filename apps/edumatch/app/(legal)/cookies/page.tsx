import type { Metadata } from "next";
import { cookies } from "next/headers";
import { cookiePolicy } from "@asafarim/gdpr-be/documents";
import { resolveLocaleFromCookie } from "@asafarim/shared-i18n/server";
import { LegalDocument } from "@/components/LegalDocument";
import { gdpr, legalLanguage } from "@/content/gdpr";

export const metadata: Metadata = {
  title: "Cookies",
  description: "The cookies EduMatch uses, and how to change your choice.",
};

export default async function CookiesPage() {
  const language = legalLanguage(resolveLocaleFromCookie((await cookies()).toString()));
  return <LegalDocument document={cookiePolicy(gdpr, language)} />;
}
