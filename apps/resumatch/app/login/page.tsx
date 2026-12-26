import { PageHeader } from "@asafarim/ui";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { authMode } from "../../lib/accounts";
import { safeReturnPath } from "../../lib/accounts/mode";
import { getAppSession } from "../../lib/accounts/session";
import { getTranslator, uiLocale } from "../../lib/i18n-server";
import { AuthForm } from "../components/accounts/AuthForm";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslator()).t("resumatch.login.title") };
}

/** Only with ResuMatch's own accounts (RESUMATCH_AUTH_MODE=app-auth); Hub has this page otherwise. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string | string[] }> }) {
  if (authMode().kind === "platform") notFound();
  const returnTo = safeReturnPath((await searchParams).callbackUrl);
  if (await getAppSession()) redirect(returnTo);
  const { t, locale } = await getTranslator();
  return (
    <div className="rm-account rm-account--narrow">
      <PageHeader title={t("resumatch.login.title")} description={t("resumatch.login.intro")} />
      <section className="rx-panel">
        <AuthForm kind="login" returnTo={returnTo} locale={uiLocale(locale)} />
      </section>
      <p className="rx-panel__note">{t("resumatch.register.kept")}</p>
    </div>
  );
}
