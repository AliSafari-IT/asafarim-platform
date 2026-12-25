import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * The shared e-mail templates in ResuMatch's own database: the migration the
 * migrator runs, the welcome mail end to end (fixture transport), switching
 * it off in the editor, and the audit row each change writes. Guarded behind
 * `RESUMATCH_TEST_DATABASE_URL`; `pnpm test` never touches a database.
 */

const TEST_DB = process.env.RESUMATCH_TEST_DATABASE_URL;
if (TEST_DB) {
  process.env.RESUMATCH_DATABASE_URL = TEST_DB;
  process.env.RESUMATCH_EMAIL_TRANSPORT = "fixture";
}

describe.skipIf(!TEST_DB)("ResuMatch system e-mails", () => {
  let pg: typeof import("pg");
  let pool: import("pg").Pool;
  let service: typeof import("./service");
  const actor = { type: "platform_user", id: `email-test-${Date.now()}` };

  beforeAll(async () => {
    pg = (await import("pg")).default as unknown as typeof import("pg");
    pool = new pg.Pool({ connectionString: TEST_DB, max: 2 });
    const { migrate } = await import("@asafarim/email-templates/migrations");
    await migrate(pool, { schema: "email_templates" });
    // Running it again is a no-op: the migrator runs on every deploy.
    expect(await migrate(pool, { schema: "email_templates" })).toEqual([]);
    service = await import("./service");
  });

  it("reports a mail that never left as not sent, and never throws", async () => {
    process.env.RESUMATCH_EMAIL_TRANSPORT = "disabled";
    service.fixtureSystemMail.length = 0;
    try {
      await expect(service.sendWelcomeEmail("new.candidate@resumatch.test", { name: "Ali", locale: "en" })).resolves.toBeUndefined();
      await expect(service.getEmailTemplates().send("welcome", { to: "x@resumatch.test", locale: "en" })).rejects.toBeInstanceOf(
        service.SystemEmailNotSentError,
      );
      expect(service.fixtureSystemMail).toHaveLength(0);
    } finally {
      process.env.RESUMATCH_EMAIL_TRANSPORT = "fixture";
    }
  });

  afterAll(async () => {
    await pool?.query(`DELETE FROM public.audit_events WHERE metadata->>'actorId' = $1`, [actor.id]);
    await pool?.end();
  });

  it("keeps its tables out of Prisma's public schema", async () => {
    const { rows } = await pool.query<{ table_schema: string }>(
      `SELECT DISTINCT table_schema FROM information_schema.tables WHERE table_name LIKE 'email_tpl_%'`,
    );
    expect(rows.map((r) => r.table_schema)).toEqual(["email_templates"]);
  });

  it("sends the welcome mail in the reader's language", async () => {
    service.fixtureSystemMail.length = 0;
    await service.sendWelcomeEmail("new.candidate@resumatch.test", { name: "Ali", locale: "nl" });
    expect(service.fixtureSystemMail).toHaveLength(1);
    const [mail] = service.fixtureSystemMail;
    expect(mail?.to).toBe("new.candidate@resumatch.test");
    expect(mail?.subject).toBe("Welkom bij ResuMatch");
    expect(mail?.text).toContain("Dag Ali,");
  });

  it("sends nothing once staff switch it off, and audits the change", async () => {
    const emails = service.getEmailTemplates();
    const id = await emails.idOf("welcome");
    const view = await emails.get(id);
    await emails.save({ id, expectedRev: view.rev, category: "system", name: view.name, enabled: false, texts: view.texts }, actor);
    try {
      service.fixtureSystemMail.length = 0;
      await service.sendWelcomeEmail("new.candidate@resumatch.test", { name: "Ali", locale: "en" });
      expect(service.fixtureSystemMail).toHaveLength(0);

      const { rows } = await pool.query<{ action: string }>(
        `SELECT action FROM public.audit_events WHERE metadata->>'actorId' = $1`,
        [actor.id],
      );
      expect(rows.map((r) => r.action)).toEqual(["email_template.template_save"]);
    } finally {
      // Put it back even when an assertion fails: the setting survives
      // migration re-runs, so a left-over "off" would fail the next run.
      const again = await emails.get(id);
      await emails.save({ id, expectedRev: again.rev, category: "system", name: again.name, enabled: view.enabled, texts: again.texts }, actor);
    }
  });
});
