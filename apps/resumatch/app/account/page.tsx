import { PageHeader } from "@asafarim/ui";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { authMode } from "../../lib/accounts";
import { getAppSession } from "../../lib/accounts/session";
import { getTranslator, uiLocale } from "../../lib/i18n-server";
import { AccountSecurity, DeleteAccount } from "./AccountPanels";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslator()).t("resumatch.account.title") };
}

/** One's own ResuMatch account, approved or not: passkeys, sessions, taking out the data, deleting the account. */
export default async function AccountPage() {
  if (authMode().kind === "platform") notFound();
  const session = await getAppSession();
  if (!session) redirect("/login?callbackUrl=%2Faccount");
  const { t, locale } = await getTranslator();
  return (
    <div className="rm-account">
      <PageHeader title={t("resumatch.account.title")} description={session.user.email ?? undefined} />
      <section className="rx-panel" aria-labelledby="account-security">
        <h2 id="account-security" className="rx-panel__title">
          {t("resumatch.account.security")}
        </h2>
        <p className="rx-panel__sub">{t("resumatch.account.security.hint")}</p>
        <AccountSecurity locale={uiLocale(locale)} />
      </section>
      <section className="rx-panel" aria-labelledby="account-data">
        <h2 id="account-data" className="rx-panel__title">
          {t("resumatch.account.data")}
        </h2>
        <p className="rx-panel__sub">{t("resumatch.account.data.hint")}</p>
        <div className="rm-account__actions">
          <a href="/api/data-rights" download="resumatch-export.json" className="ui-btn ui-btn--secondary">
            {t("resumatch.data.download")}
          </a>
          <DeleteAccount />
        </div>
      </section>
    </div>
  );
}
