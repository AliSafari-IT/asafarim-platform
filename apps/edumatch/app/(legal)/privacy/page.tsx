import type { Metadata } from "next";
import { cookies } from "next/headers";
import { privacyNotice } from "@asafarim/gdpr-be/documents";
import { resolveLocaleFromCookie } from "@asafarim/shared-i18n/server";
import { LegalDocument } from "@/components/LegalDocument";
import { gdpr, legalLanguage, shortVersion } from "@/content/gdpr";

export const metadata: Metadata = {
  title: "Privacy",
  description: "How EduMatch handles the personal data of students, parents, guardians and tutors, and your rights.",
};

export default async function PrivacyPage() {
  const language = legalLanguage(resolveLocaleFromCookie((await cookies()).toString()));
  const short = shortVersion[language];
  return (
    <LegalDocument document={privacyNotice(gdpr, language)}>
      <section className="edu-legal-short" aria-labelledby="short-version">
        <h2 id="short-version">{short.heading}</h2>
        <ul>
          {short.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>
    </LegalDocument>
  );
}
