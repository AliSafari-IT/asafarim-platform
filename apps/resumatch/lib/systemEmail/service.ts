import "server-only";
import { createEmailTemplates, type EmailSender, type EmailTemplates } from "@asafarim/email-templates/server";
import { Pool } from "pg";
import { getApplicationEmailConfig } from "../applicationEmail/config";
import { getEnv } from "../env";
import { logError, log } from "../observability/logger";
import { resumatchEmailBrand } from "./brand";
import { RESUMATCH_EMAIL_CATALOG, emailLocaleFor, type ResumatchSystemEmail } from "./catalog";

/**
 * The shared e-mail templates in ResuMatch's own database, in their own
 * Postgres schema (`email_templates`), so Prisma's `public` schema and its
 * drift check never see them. The tables are created by the migrator
 * (scripts/migrate-email-templates.mjs), after `prisma migrate deploy`.
 */
export const EMAIL_TEMPLATES_SCHEMA = "email_templates";

const globalForEmail = globalThis as unknown as {
  resumatchEmailPool: Pool | undefined;
  resumatchEmailTemplates: EmailTemplates<ResumatchSystemEmail> | undefined;
};

/** A small pool of its own: the package talks plain `pg`, Prisma keeps its adapter's pool. */
function pool(): Pool {
  globalForEmail.resumatchEmailPool ??= new Pool({ connectionString: getEnv().databaseUrl, max: 3 });
  return globalForEmail.resumatchEmailPool;
}

/**
 * Hands a rendered mail to the same relay the application e-mails use
 * (RESUMATCH_SMTP_* falling back to SMTP_*), from the platform's verified
 * address with "ResuMatch" as the name. `fixture` keeps the mail in memory;
 * `disabled` or an incomplete setup sends nothing.
 */
export const fixtureSystemMail: { to: string; subject: string; text: string; html: string }[] = [];

const sender: EmailSender = {
  async send(mail) {
    const config = getApplicationEmailConfig();
    if (config.unavailableReason || !config.fromAddress) {
      log.info("system_email.not_sent", { reason: config.unavailableReason ?? "no_from_address" });
      return;
    }
    if (config.transport === "fixture") {
      fixtureSystemMail.push({ to: mail.to, subject: mail.subject, text: mail.text, html: mail.html });
      return;
    }
    if (!config.smtp) return;
    const nodemailer = await import("nodemailer");
    const transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      requireTLS: config.smtp.requireTls,
      auth: { user: config.smtp.user, pass: config.smtp.password },
      connectionTimeout: Math.min(config.timeoutMs, 15_000),
      greetingTimeout: Math.min(config.timeoutMs, 15_000),
      socketTimeout: config.timeoutMs,
    });
    await transporter.sendMail({
      from: { name: "ResuMatch", address: config.fromAddress },
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      attachments: mail.inlineImages.map((image) => ({
        cid: image.cid,
        filename: image.filename,
        contentType: image.contentType,
        content: image.base64,
        encoding: "base64",
      })),
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  },
};

export function getEmailTemplates(): EmailTemplates<ResumatchSystemEmail> {
  globalForEmail.resumatchEmailTemplates ??= createEmailTemplates({
    db: pool(),
    schema: EMAIL_TEMPLATES_SCHEMA,
    catalog: RESUMATCH_EMAIL_CATALOG,
    brand: resumatchEmailBrand(getEnv().appUrl),
    sender,
    // Who changed which template, in the same transaction as the change:
    // field names only (never the words), like every other audit row.
    async onAudit(event, { tx, actor }) {
      await tx.query(
        `INSERT INTO public.audit_events (id, "workspaceId", action, metadata, "createdAt")
         VALUES (gen_random_uuid()::text, NULL, $1, $2::jsonb, now())`,
        [
          `email_template.${event.action.replace(".", "_")}`,
          JSON.stringify({
            actorType: actor.type,
            actorId: actor.id,
            ...("templateId" in event ? { templateId: event.templateId } : { imageId: event.imageId }),
            ...("data" in event ? { data: event.data } : {}),
          }),
        ],
      );
    },
  });
  return globalForEmail.resumatchEmailTemplates;
}

/**
 * The welcome mail for a workspace that was just created. Never throws: a
 * mail that can't go out must not break the first visit, so a failure is
 * logged (without the address) and dropped. Not retried either; a person
 * who misses it loses nothing they need.
 */
export async function sendWelcomeEmail(to: string, input: { name: string | null; locale: string | null }): Promise<void> {
  try {
    const result = await getEmailTemplates().send("welcome", {
      to,
      locale: emailLocaleFor(input.locale),
      name: input.name ?? "",
    });
    log.info("system_email.welcome", { sent: result.sent });
  } catch (error) {
    logError("system_email.welcome.failed", error);
  }
}
