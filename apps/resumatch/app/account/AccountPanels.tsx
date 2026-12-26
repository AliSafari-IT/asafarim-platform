"use client";

import { Passkeys, type UiLocale } from "@asafarim/app-auth/react";
import { useTranslation } from "@asafarim/shared-i18n";
import { Alert, Button, ConfirmDialog } from "@asafarim/ui";
import { useState } from "react";

export function AccountSecurity({ locale }: { locale: UiLocale }) {
  return (
    <>
      <Passkeys locale={locale} />
      <SignOutEverywhere />
    </>
  );
}

/** Not the package's button: that one leaves the page even when signing out failed. */
function SignOutEverywhere() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"failed" | "expired" | null>(null);

  async function signOut() {
    setBusy(true);
    setProblem(null);
    const response = await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ everywhere: true }),
    }).catch(() => null);
    if (response?.ok) {
      window.location.assign("/");
      return;
    }
    setBusy(false);
    // 401: this session ended already, so the others were not signed out either.
    setProblem(response?.status === 401 ? "expired" : "failed");
  }

  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={() => void signOut()}>
        {t("resumatch.account.signOutEverywhere")}
      </Button>
      {problem ? (
        <Alert tone="error">
          {t(`resumatch.account.signOutEverywhere.${problem}`)}{" "}
          {problem === "expired" ? <a href="/login?callbackUrl=/account">{t("resumatch.login.title")}</a> : null}
        </Alert>
      ) : null}
    </>
  );
}

export function DeleteAccount() {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"failed" | "unknown" | null>(null);

  async function remove() {
    setConfirming(false);
    setBusy(true);
    setProblem(null);
    const response = await fetch("/api/account", { method: "DELETE" }).catch(() => null);
    if (response?.status === 200) {
      window.location.assign("/");
      return;
    }
    if (response?.status === 401) {
      window.location.assign("/login?callbackUrl=/account");
      return;
    }
    setBusy(false);
    // Only 207 says that the account is still there.
    setProblem(response?.status === 207 ? "failed" : "unknown");
  }

  return (
    <>
      <Button variant="danger" disabled={busy} onClick={() => setConfirming(true)}>
        {t("resumatch.account.delete")}
      </Button>
      {problem ? <Alert tone="error">{t(`resumatch.account.delete.${problem}`)}</Alert> : null}
      <ConfirmDialog
        open={confirming}
        title={t("resumatch.account.delete")}
        message={t("resumatch.account.delete.message")}
        confirmLabel={t("resumatch.account.delete.confirm")}
        cancelLabel={t("resumatch.data.dialog.cancel")}
        tone="danger"
        onConfirm={() => void remove()}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}
