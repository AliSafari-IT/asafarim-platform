"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "@asafarim/shared-i18n";
import { useSkillsPending } from "../../../../components/tailoring/SkillsPending";

/**
 * "Show publications and research on this CV". Saves the choice on this CV
 * only (PATCH /api/tailor/[id]); the profile and other CVs are unchanged.
 * The downloads wait until the refreshed CV is on screen.
 */
export function ResearchToggle({ id, initialShown }: { id: string; initialShown: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [shown, setShown] = useState(initialShown);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const { setHeld } = useSkillsPending();
  const pending = busy || refreshing;

  useEffect(() => {
    setHeld(pending);
    return () => setHeld(false);
  }, [pending, setHeld]);

  async function change(next: boolean) {
    setBusy(true);
    setFailed(false);
    setShown(next);
    try {
      const response = await fetch(`/api/tailor/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ showResearch: next }),
      });
      if (!response.ok) throw new Error(String(response.status));
      startRefresh(() => router.refresh());
    } catch {
      setShown(!next);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rm-appearance__setting">
      <label className="rm-photo-toggle rm-appearance__control">
        <input
          type="checkbox"
          checked={shown}
          disabled={pending}
          onChange={(event) => void change(event.target.checked)}
          data-testid="cv-research-toggle"
        />
        {t("resumatch.research.toggle.label")}
        {failed ? (
          <span role="alert" className="rm-photo-toggle__error">
            {" "}
            {t("resumatch.photo.toggle.failed")}
          </span>
        ) : null}
      </label>
      <p className="rm-appearance__hint">{t("resumatch.research.toggle.hint")}</p>
    </div>
  );
}
