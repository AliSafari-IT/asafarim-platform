import { Button, PageHeader } from "@asafarim/ui";
import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { peopleBudgets } from "../../../lib/accounts/people";
import { currentAdmin } from "../../../lib/accounts/session";
import { setWorkspaceBudget, workspaceBudgetUpdateSchema } from "../../../lib/ai/workspaceBudget";
import { getTranslator } from "../../../lib/i18n-server";
import { defaultMonthlyBudgetUsd } from "../../../lib/tailoring/ai/quota";
import { PeopleAccess } from "../../components/accounts/Access";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslator()).t("resumatch.people.title") };
}

async function saveBudget(form: FormData) {
  "use server";
  if (!(await currentAdmin())) notFound();
  const text = String(form.get("budget") ?? "").trim();
  const parsed = workspaceBudgetUpdateSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    budgetUsd: text === "" ? null : Number(text),
  });
  if (parsed.success) await setWorkspaceBudget(parsed.data);
  revalidatePath("/admin/people");
}

/** Who may use ResuMatch, and how much AI each person may use. Administrators of ResuMatch only; a 404 for others. */
export default async function PeoplePage() {
  if (!(await currentAdmin())) notFound();
  const { t, locale } = await getTranslator();
  const [people, everybody] = await Promise.all([peopleBudgets(), defaultMonthlyBudgetUsd()]);
  const usd = new Intl.NumberFormat(locale, { style: "currency", currency: "USD" });
  return (
    <div className="rm-account rm-account--wide">
      <PageHeader title={t("resumatch.people.title")} description={t("resumatch.people.intro")} />
      <section className="rx-panel" aria-labelledby="people-access">
        <h2 id="people-access" className="rx-panel__title">
          {t("resumatch.access.title")}
        </h2>
        <PeopleAccess />
      </section>
      <section className="rx-panel" aria-labelledby="people-budget">
        <h2 id="people-budget" className="rx-panel__title">
          {t("resumatch.people.budget")}
        </h2>
        <p className="rx-panel__sub">{t("resumatch.people.budget.hint", { budget: usd.format(everybody) })}</p>
        {people.length === 0 ? (
          <p>{t("resumatch.access.empty")}</p>
        ) : (
          <div className="rm-table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t("resumatch.access.person")}</th>
                  <th scope="col">{t("resumatch.people.month")}</th>
                  <th scope="col">{t("resumatch.people.limit")}</th>
                </tr>
              </thead>
              <tbody>
                {people.map((person) => (
                  <tr key={person.workspaceId}>
                    <th scope="row">{person.email}</th>
                    <td>{usd.format(person.monthUsd)}</td>
                    <td>
                      <form action={saveBudget} className="rm-account__actions">
                        <input type="hidden" name="workspaceId" value={person.workspaceId} />
                        <input
                          type="number"
                          name="budget"
                          min={0}
                          max={100000}
                          step="0.01"
                          defaultValue={person.overrideUsd ?? ""}
                          placeholder={String(everybody)}
                          aria-label={`${t("resumatch.people.limit")}: ${person.email}`}
                        />
                        <Button type="submit" variant="secondary" size="sm">
                          {t("resumatch.settings.save")}
                        </Button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
