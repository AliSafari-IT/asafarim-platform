import "server-only";
import { readFileSync } from "node:fs";
import { createEmailTemplates, type EmailSender, type EmailTemplates } from "@asafarim/email-templates/server";
import { pool } from "@/db/client";
import { authMode } from "@/lib/auth";
import { DEFAULT_PUBLIC_URL } from "@/lib/bundle-ref";
import { testoraEmailBrand } from "./brand";
import { TESTORA_EMAIL_CATALOG, type TestoraSystemEmail } from "./catalog";
import { appAuthAddress, claimWelcome, identityAddress } from "./recipients";
export { summarizeReports } from "./recipients";

/**
 * The shared e-mail templates in Testora's own database, in their own
 * Postgres schema (`email_templates`), next to Drizzle's tables, never in
 * them. src/db/migrate.ts creates them after Testora's own migrations.
 */
export const EMAIL_TEMPLATES_SCHEMA = "email_templates";

/** Thrown by the sender when a mail can't leave (no mail server in this mode), so nothing reports it as sent. */
export class SystemEmailNotSentError extends Error {
  constructor(readonly reasonCode: string) {
    super(`system e-mail not sent: ${reasonCode}`);
    this.name = "SystemEmailNotSentError";
  }
}

/** In tests and local runs with TESTORA_EMAIL_TRANSPORT=fixture: mails are kept here instead of sent. */
export const fixtureSystemMail: { to: string; subject: string; text: string; html: string }[] = [];

const SEND_TIMEOUT_MS = 30_000;

/** Log lines carry an event and reason codes only: never an address, a subject or a body. */
function logLine(event: string, fields: Record<string, string>): void {
  console.info(JSON.stringify({ scope: "testora.system-email", event, ...fields }));
}

/**
 * Through the mail server app-auth already uses (TESTORA_SMTP_*, else the
 * platform's SMTP_*): the same host, TLS or STARTTLS with the certificate
 * verified, the same From. Only app-auth mode has one; elsewhere a mail
 * can't leave and the sender says so.
 */
const sender: EmailSender = {
  async send(mail) {
    if (process.env.TESTORA_EMAIL_TRANSPORT === "fixture") {
      fixtureSystemMail.push({ to: mail.to, subject: mail.subject, text: mail.text, html: mail.html });
      return;
    }
    if (authMode.kind !== "app-auth") throw new SystemEmailNotSentError("no_mail_server");
    const smtp = authMode.smtp;
    const nodemailer = await import("nodemailer");
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.security === "tls",
      requireTLS: smtp.security === "starttls",
      auth: smtp.user ? { user: smtp.user, pass: smtp.password ?? "" } : undefined,
      tls: smtp.caFile ? { ca: readFileSync(smtp.caFile) } : undefined,
      name: new URL(authMode.origin).hostname,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: SEND_TIMEOUT_MS,
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sending = transporter.sendMail({
      from: smtp.from,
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
    sending.catch(() => {}); // settled after a timeout: nothing left to report
    try {
      // socketTimeout resets on every byte, so it bounds no whole send: this does.
      await Promise.race([
        sending,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new SystemEmailNotSentError("timeout")), SEND_TIMEOUT_MS);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      transporter.close();
    }
  },
};

const globalForEmail = globalThis as unknown as { testoraEmailTemplates?: EmailTemplates<TestoraSystemEmail> };

export function publicOrigin(): string {
  return authMode.kind === "platform" ? DEFAULT_PUBLIC_URL : authMode.origin;
}

export function getEmailTemplates(): EmailTemplates<TestoraSystemEmail> {
  globalForEmail.testoraEmailTemplates ??= createEmailTemplates({
    db: pool,
    schema: EMAIL_TEMPLATES_SCHEMA,
    catalog: TESTORA_EMAIL_CATALOG,
    brand: testoraEmailBrand(publicOrigin()),
    sender,
    // Field names and ids only, in the same transaction as the change, like every other Testora audit line.
    onAudit(event, { actor }) {
      logLine("template.audit", {
        action: event.action,
        actorType: actor.type,
        actorId: actor.id,
        ...("templateId" in event ? { templateId: event.templateId } : { imageId: event.imageId }),
        ...("data" in event && "changed" in event.data ? { changed: event.data.changed.join(",") } : {}),
      });
    },
  });
  return globalForEmail.testoraEmailTemplates;
}

/** Sends a system mail to `to`. Never throws: a mail that can't go out must never fail what triggered it. */
async function deliver(
  key: TestoraSystemEmail,
  to: string | null,
  variables: Record<string, string | undefined>,
  name?: string | null,
): Promise<void> {
  if (!to) {
    logLine(key, { outcome: "not_sent", reasonCode: "no_address" });
    return;
  }
  try {
    const result = await getEmailTemplates().send(key, { to, locale: "en", name: name ?? "", variables });
    logLine(key, { outcome: result.sent ? "sent" : "off" });
  } catch (error) {
    if (error instanceof SystemEmailNotSentError) {
      logLine(key, { outcome: "not_sent", reasonCode: error.reasonCode });
      return;
    }
    console.error(JSON.stringify({ scope: "testora.system-email", event: key, outcome: "failed", errorName: (error as Error)?.name ?? "Error" }));
  }
}

const appAuthOrigin = () => (authMode.kind === "app-auth" ? authMode.origin : null);

const welcomeChecked = new Set<string>();
const WELCOME_WINDOW_HOURS = 24;

/**
 * The welcome mail, once per account and only for an account created in the
 * last 24 hours, so the people who signed up before this shipped never get
 * one. The first request that records it in system_email_sends sends it;
 * each process asks the database once per account.
 */
export async function maybeSendWelcome(userId: string): Promise<void> {
  if (authMode.kind !== "app-auth" || welcomeChecked.has(userId)) return;
  welcomeChecked.add(userId);
  try {
    if (!(await claimWelcome(pool, userId, WELCOME_WINDOW_HOURS))) return;
    await deliver("welcome", await appAuthAddress(pool, userId), {});
  } catch (error) {
    welcomeChecked.delete(userId); // a database blip: ask again on the next request
    console.error(JSON.stringify({ scope: "testora.system-email", event: "welcome", outcome: "failed", errorName: (error as Error)?.name ?? "Error" }));
  }
}

const ROLE_LABELS: Record<string, string> = { tester: "Tester", admin: "Admin", superadmin: "Superadmin" };

/** Tells the person who asked for a role what an admin decided. */
export async function notifyRequestDecided(
  requester: { iss: string; sub: string },
  role: string,
  decision: "approve" | "deny",
): Promise<void> {
  const to = await identityAddress(pool, requester, appAuthOrigin()).catch(() => null);
  await deliver("access_request_decided", to, {
    role: ROLE_LABELS[role] ?? role,
    decision: decision === "approve" ? "approved" : "declined",
  });
}

export interface RunSummary {
  ownerId: string | null;
  label: string | null;
  projectId: string | null;
  outcome: "passed" | "failed" | "error";
  passed: number;
  failed: number;
  total: number;
}

/** Tells the person who started a run how it ended. */
export async function notifyRunFinished(run: RunSummary): Promise<void> {
  const to = await appAuthAddress(pool, run.ownerId).catch(() => null);
  await deliver("run_finished", to, {
    run_label: run.label || run.projectId || "Your test run",
    run_outcome: run.outcome === "passed" ? "passed" : run.outcome === "failed" ? "failed" : "could not finish",
    passed: String(run.passed),
    failed: String(run.failed),
    total: String(run.total),
    run_url: new URL("/results", publicOrigin()).toString(),
  });
}
