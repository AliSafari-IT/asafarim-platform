import { Alert, Button, PageHeader } from "@asafarim/ui";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { currentAdmin } from "../../../lib/accounts/session";
import { getEnv } from "../../../lib/env";
import { getTranslator } from "../../../lib/i18n-server";
import { saveSettings, storedSettings, type SettingKey } from "../../../lib/settings";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslator()).t("resumatch.settings.title") };
}

const FIELDS: { key: SettingKey; label: string; money: boolean }[] = [
  { key: "resumatch.aiMonthlyBudgetUsd", label: "resumatch.settings.personBudget", money: true },
  { key: "resumatch.aiGlobalMonthlyBudgetUsd", label: "resumatch.settings.totalBudget", money: true },
  { key: "resumatch.ai.openaiModel", label: "resumatch.settings.openaiModel", money: false },
  { key: "resumatch.ai.anthropicModel", label: "resumatch.settings.anthropicModel", money: false },
];

async function save(form: FormData) {
  "use server";
  const admin = await currentAdmin();
  if (!admin) notFound();
  // An empty field means the standard value, as the page says.
  const values = FIELDS.map(({ key, money }) => {
    const text = String(form.get(key) ?? "").trim();
    return [key, text === "" ? null : money ? Number(text) : text] as const;
  });
  const ok = await saveSettings(Object.fromEntries(values), admin.id);
  redirect(`/admin/settings?${ok ? "saved" : "invalid"}=1`);
}

/** ResuMatch's own AI budgets and models. Administrators of ResuMatch only; a 404 for others. */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; invalid?: string }> }) {
  if (!(await currentAdmin())) notFound();
  const [{ t }, stored, query] = await Promise.all([getTranslator(), storedSettings(), searchParams]);
  const env = getEnv();
  const standard: Partial<Record<SettingKey, string>> = {
    "resumatch.aiMonthlyBudgetUsd": String(env.aiMonthlyBudgetUsd),
    "resumatch.aiGlobalMonthlyBudgetUsd": env.aiGlobalMonthlyBudgetUsd === null ? undefined : String(env.aiGlobalMonthlyBudgetUsd),
  };
  return (
    <div className="rm-account">
      <PageHeader title={t("resumatch.settings.title")} description={t("resumatch.settings.intro")} />
      {query.saved ? <Alert tone="info">{t("resumatch.settings.saved")}</Alert> : null}
      {query.invalid ? <Alert tone="error">{t("resumatch.settings.invalid")}</Alert> : null}
      <form action={save} className="rx-panel rm-account__form">
        {FIELDS.map(({ key, label, money }) => (
          <label key={key}>
            {t(label)}
            <input
              name={key}
              defaultValue={stored[key] ?? ""}
              placeholder={standard[key] ?? t("resumatch.settings.standard")}
              {...(money ? { type: "number", min: 0, max: 100000, step: "0.01" } : { type: "text", maxLength: 100 })}
            />
          </label>
        ))}
        <div>
          <Button type="submit">{t("resumatch.settings.save")}</Button>
        </div>
      </form>
    </div>
  );
}
