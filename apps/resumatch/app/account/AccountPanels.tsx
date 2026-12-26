"use client";

import { Passkeys, SignOut, type UiLocale } from "@asafarim/app-auth/react";
import { useTranslation } from "@asafarim/shared-i18n";
import { Alert, Button, ConfirmDialog } from "@asafarim/ui";
import { useState } from "react";

export function AccountSecurity({ locale }: { locale: UiLocale }) {
  return (
    <>
      <Passkeys locale={locale} />
      <SignOut everywhere locale={locale} afterSignOut="/" />
    </>
  );
}

export function DeleteAccount() {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    setConfirming(false);
    setBusy(true);
    setFailed(false);
    const response = await fetch("/api/account", { method: "DELETE" }).catch(() => null);
    if (response?.status === 200) {
      window.location.assign("/");
      return;
    }
    setBusy(false);
    setFailed(true);
  }

  return (
    <>
      <Button variant="danger" disabled={busy} onClick={() => setConfirming(true)}>
        {t("resumatch.account.delete")}
      </Button>
      {failed ? <Alert tone="error">{t("resumatch.account.delete.failed")}</Alert> : null}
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
