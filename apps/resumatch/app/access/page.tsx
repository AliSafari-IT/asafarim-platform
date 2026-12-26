import { PageHeader } from "@asafarim/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { authMode } from "../../lib/accounts";
import { getTranslator } from "../../lib/i18n-server";
import { AccessStatus } from "../components/accounts/Access";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslator()).t("resumatch.access.title") };
}

/** Where proxy.ts sends a signed-in person whose account is not approved. */
export default async function AccessPage() {
  if (authMode().kind === "platform") notFound();
  const { t } = await getTranslator();
  return (
    <div className="rm-account">
      <PageHeader title={t("resumatch.access.title")} description={t("resumatch.access.intro")} />
      <section className="rx-panel">
        <AccessStatus />
      </section>
    </div>
  );
}
