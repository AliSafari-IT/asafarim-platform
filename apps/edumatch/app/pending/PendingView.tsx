"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { useTranslation } from "@asafarim/shared-i18n";
import { CONTACT_EMAIL } from "@/lib/contact";
import { hasEduAccess } from "@/lib/roles";

export function PendingView() {
  const { t } = useTranslation();
  const pathname = usePathname();
  const { data: session, update } = useSession();
  const [checking, setChecking] = useState(false);
  const approved = hasEduAccess(session?.user?.roles ?? []);

  // The session cookie still held the old roles when the proxy looked at it.
  // Reading the session renews the cookie, so the requested page opens now.
  useEffect(() => {
    if (!approved) return;
    if (pathname === "/pending") window.location.assign("/");
    else window.location.reload();
  }, [approved, pathname]);

  async function checkAgain() {
    setChecking(true);
    try {
      await update();
    } finally {
      setChecking(false);
    }
  }

  return (
    <section className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-bold text-[var(--color-text)]">
        {t("edumatch.pending.title")}
      </h1>
      <p className="mt-4 text-[var(--color-text)]">{t("edumatch.pending.body")}</p>
      <p className="mt-4 text-[var(--color-text)]">
        {t("edumatch.pending.contact")}{" "}
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          className="text-[var(--color-primary)] underline"
        >
          {CONTACT_EMAIL}
        </a>
      </p>
      <button
        type="button"
        onClick={() => void checkAgain()}
        disabled={checking}
        className="mt-6 block rounded-lg border border-[var(--color-border)] px-4 py-2 text-[var(--color-text)] disabled:opacity-60"
      >
        {t("edumatch.pending.check")}
      </button>
      <Link
        href="/about-this-project"
        className="mt-6 inline-block text-[var(--color-primary)] underline"
      >
        {t("edumatch.pending.about")}
      </Link>
    </section>
  );
}
