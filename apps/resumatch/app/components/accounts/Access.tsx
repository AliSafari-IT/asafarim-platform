"use client";

import { AccessProvider, ManageAccess, ProtectedAction } from "@asafarim/access-control/react";
import { useTranslation } from "@asafarim/shared-i18n";
import Link from "next/link";
import { useMemo } from "react";
import { accessLabels } from "./labels";

/** Where a person stands: the reason, the form to ask for access, or the way in. The server decides, on every request. */
export function AccessStatus() {
  const { t } = useTranslation();
  const labels = useMemo(() => accessLabels(t), [t]);
  return (
    <AccessProvider labels={labels}>
      <ProtectedAction action="workspace.use">
        <p>{t("resumatch.access.open")}</p>
        <Link href="/workspace" className="ui-btn ui-btn--primary">
          {t("resumatch.access.start")}
        </Link>
      </ProtectedAction>
    </AccessProvider>
  );
}

export function PeopleAccess() {
  const { t } = useTranslation();
  const labels = useMemo(() => accessLabels(t), [t]);
  return (
    <AccessProvider labels={labels}>
      <ManageAccess />
    </AccessProvider>
  );
}
