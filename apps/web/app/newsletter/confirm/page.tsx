import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Card } from "@asafarim/ui";
import {
  getServerTranslator,
  resolveLocaleFromCookie,
} from "@asafarim/shared-i18n/server";
import webDictionaries from "../../../lib/i18n-dictionaries";
import { ConfirmForm } from "./ConfirmForm";

export const metadata: Metadata = {
  title: "Confirm your subscription",
  robots: { index: false, follow: false },
  // The URL carries the confirmation token.
  referrer: "no-referrer",
};

export default async function ConfirmNewsletterPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const locale = resolveLocaleFromCookie((await cookies()).toString());
  const t = getServerTranslator(locale, webDictionaries);

  return (
    <div style={{ maxWidth: "34rem", margin: "var(--space-5) auto" }}>
      <Card variant="studio" title={t("web.newsletter.confirm.title")}>
        <ConfirmForm
          token={typeof token === "string" ? token : ""}
          labels={{
            body: t("web.newsletter.confirm.body"),
            cta: t("web.newsletter.confirm.cta"),
            pending: t("web.newsletter.confirm.pending"),
            done: t("web.newsletter.confirm.done"),
            invalid: t("web.newsletter.confirm.invalid"),
            error: t("web.newsletter.confirm.error"),
            back: t("web.newsletter.confirm.back"),
          }}
        />
      </Card>
    </div>
  );
}
