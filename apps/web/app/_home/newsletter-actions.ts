"use server";

import { createHash, randomBytes } from "node:crypto";
import { createTransport } from "@asafarim/auth/mailer";
import { prisma } from "@asafarim/db";
import { getPlatformLinks } from "@asafarim/ui";
import { headers } from "next/headers";
import { site } from "../../content/site";
import { clientKey } from "../../lib/tools/server/admission";
import { ContactRateLimiter, MIN_FILL_MS } from "../contact/spam";
import {
  buildNewsletterConfirmationEmail,
  buildNewsletterIncentiveEmail,
  NEWSLETTER_INCENTIVE_FILENAME,
  resolveNewsletterIncentivePath,
} from "./newsletter-incentive";

export type NewsletterFormState =
  | { status: "idle" }
  | { status: "success" }
  | { status: "error"; message: string };

export type NewsletterConfirmState = {
  status: "idle" | "success" | "invalid" | "error";
};

const HOUR_MS = 60 * 60 * 1000;
const CONFIRM_TTL_HOURS = 48;
/** One confirmation email per address in this window, whoever asks for it. */
const RESEND_COOLDOWN_MS = HOUR_MS;

// In memory, like the contact form: the web container runs one replica.
/** Signup attempts per visitor. */
const clientLimiter = new ContactRateLimiter(5, HOUR_MS);
/** Confirmation emails in total, so many addresses can't drain the SMTP quota. */
const globalLimiter = new ContactRateLimiter(30, HOUR_MS);
/** Guide deliveries under way, by subscriber, so parallel confirmations share one. */
const deliveries = new Map<string, Promise<void>>();

/** Domains used only by bot signups, subdomains included. They bounce our mail. */
const BLOCKED_DOMAINS = ["coeduca.us"];

/** Why this signup is a bot's, or `null` when it looks like a person's. */
function botReason(formData: FormData, email: string): string | null {
  if (String(formData.get("company") ?? "").trim()) return "honeypot";
  // Set by the browser on submit; a script posting the form directly omits it.
  const elapsed = String(formData.get("elapsedMs") ?? "");
  if (!/^\d{1,12}$/.test(elapsed)) return "no_timing";
  if (Number(elapsed) < MIN_FILL_MS) return "too_fast";
  const domain = email.slice(email.lastIndexOf("@") + 1);
  if (BLOCKED_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) {
    return "blocked_domain";
  }
  return null;
}

const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

function isValidEmail(email: string): boolean {
  if (email.length > 200 || email.length < 3) return false;

  const [local, domain, ...rest] = email.split("@");
  if (!local || !domain || rest.length > 0 || local.length > 64) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return false;
  }
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return false;
  if (domain.length > 253 || !domain.includes(".")) return false;

  return domain.split(".").every(
    (label) =>
      label.length > 0 &&
      label.length <= 63 &&
      /^[a-z0-9-]+$/i.test(label) &&
      !label.startsWith("-") &&
      !label.endsWith("-"),
  );
}

/**
 * Homepage email capture, step 1 of a double opt-in: stores the address and
 * sends a confirmation link. The guide and the owner notification wait for
 * `confirmNewsletterSubscription`.
 *
 * A bot submission (see `botReason`), an address that is already subscribed,
 * and one that was mailed recently all return the normal success without
 * sending, so bots learn nothing and the form never reveals who is subscribed.
 */
export async function subscribeToNewsletter(
  _prevState: NewsletterFormState,
  formData: FormData,
): Promise<NewsletterFormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const bot = botReason(formData, email);
  if (bot) {
    console.warn(`[newsletter] Signup dropped as a bot: ${bot}`);
    return { status: "success" };
  }

  if (!isValidEmail(email)) {
    return { status: "error", message: "Please enter a valid email address." };
  }

  const rateLimited: NewsletterFormState = {
    status: "error",
    message: "Too many signups right now. Please try again in an hour.",
  };
  if (!clientLimiter.allow(clientKey(await headers()))) {
    return rateLimited;
  }

  // Reserved before the address is looked up, so a full quota gets the same
  // answer for every address. Handed back below unless an email went out.
  if (!globalLimiter.allow("all")) {
    console.warn("[newsletter] Global confirmation email limit reached");
    return rateLimited;
  }
  let sent = false;

  try {
    const now = new Date();
    const cooldownStart = new Date(now.getTime() - RESEND_COOLDOWN_MS);

    const existing = await prisma.newsletterSubscriber.findUnique({
      where: { email },
    });
    if (
      existing &&
      ((existing.confirmedAt &&
        !existing.unsubscribedAt &&
        existing.incentiveSentAt) ||
        (existing.confirmSentAt && existing.confirmSentAt > cooldownStart))
    ) {
      return { status: "success" };
    }

    const subscriber = await prisma.newsletterSubscriber.upsert({
      where: { email },
      create: { email, source: "web-home" },
      update: {},
    });

    // Claiming the cooldown in one statement keeps parallel submissions from
    // each sending an email.
    const token = randomBytes(32).toString("base64url");
    const confirmTokenHash = hashToken(token);
    const claimed = await prisma.newsletterSubscriber.updateMany({
      where: {
        id: subscriber.id,
        OR: [{ confirmSentAt: null }, { confirmSentAt: { lte: cooldownStart } }],
      },
      data: {
        confirmTokenHash,
        confirmSentAt: now,
        confirmExpiresAt: new Date(now.getTime() + CONFIRM_TTL_HOURS * HOUR_MS),
      },
    });
    if (claimed.count === 0) {
      return { status: "success" };
    }

    try {
      const confirmUrl = new URL("/newsletter/confirm", getPlatformLinks().web);
      confirmUrl.searchParams.set("token", token);
      const { transporter, from } = await createTransport();
      // No bcc: the message holds a live link meant only for this address.
      await transporter.sendMail({
        from,
        to: email,
        ...buildNewsletterConfirmationEmail(confirmUrl.href, CONFIRM_TTL_HOURS),
      });
      sent = true;
    } catch (error) {
      // Release the cooldown so the visitor can retry straight away, and keep
      // the link from an earlier email working if it hasn't expired.
      const previousLink =
        subscriber.confirmExpiresAt && subscriber.confirmExpiresAt > now
          ? {
              confirmTokenHash: subscriber.confirmTokenHash,
              confirmExpiresAt: subscriber.confirmExpiresAt,
            }
          : {};
      await prisma.newsletterSubscriber.updateMany({
        where: { id: subscriber.id, confirmTokenHash },
        data: { confirmSentAt: null, ...previousLink },
      });
      throw error;
    }

    return { status: "success" };
  } catch (error) {
    console.error("[newsletter] Confirmation email failed", error);
    return {
      status: "error",
      message:
        "We could not send the confirmation email right now. Please check the address and try again in a moment.",
    };
  } finally {
    if (!sent) globalLimiter.release("all");
  }
}

/**
 * Step 2: runs when the visitor presses the button on /newsletter/confirm.
 * It is a form post, not a page load, because mail scanners open links.
 * The guide is sent once; if delivery fails the same link can be retried.
 */
export async function confirmNewsletterSubscription(
  _prevState: NewsletterConfirmState,
  formData: FormData,
): Promise<NewsletterConfirmState> {
  const token = String(formData.get("token") ?? "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return { status: "invalid" };

  try {
    const now = new Date();
    const subscriber = await prisma.newsletterSubscriber.findUnique({
      where: { confirmTokenHash: hashToken(token) },
    });
    if (!subscriber) return { status: "invalid" };

    const subscribed = subscriber.confirmedAt && !subscriber.unsubscribedAt;
    if (subscribed && subscriber.incentiveSentAt) return { status: "success" };
    if (!subscriber.confirmExpiresAt || subscriber.confirmExpiresAt <= now) {
      return { status: "invalid" };
    }

    if (!subscribed) {
      await prisma.newsletterSubscriber.update({
        where: { id: subscriber.id },
        data: { confirmedAt: now, unsubscribedAt: null },
      });
    }

    if (!subscriber.incentiveSentAt) {
      await deliverIncentiveOnce(subscriber.id, subscriber.email);
    }

    return { status: "success" };
  } catch (error) {
    console.error("[newsletter] Confirmation or guide delivery failed", error);
    return { status: "error" };
  }
}

/**
 * Joins a delivery that is already running, so a double click sends one guide
 * and both requests report how it really ended.
 */
function deliverIncentiveOnce(id: string, email: string): Promise<void> {
  const running = deliveries.get(id);
  if (running) return running;

  const delivery = (async () => {
    // Another request may have finished since the caller read the row.
    const current = await prisma.newsletterSubscriber.findUnique({
      where: { id },
    });
    if (!current?.incentiveSentAt) await deliverIncentive(id, email);
  })().finally(() => deliveries.delete(id));
  deliveries.set(id, delivery);
  return delivery;
}

async function deliverIncentive(id: string, email: string): Promise<void> {
  const attachmentPath = await resolveNewsletterIncentivePath();
  const { transporter, from, bcc } = await createTransport();
  const delivery = await transporter.sendMail({
    from,
    to: email,
    bcc,
    ...buildNewsletterIncentiveEmail(),
    attachments: [
      {
        filename: NEWSLETTER_INCENTIVE_FILENAME,
        path: attachmentPath,
        contentType: "application/pdf",
      },
    ],
  });

  // The guide is out: nothing below may turn that into a failure and a resend.
  try {
    await prisma.newsletterSubscriber.update({
      where: { id },
      data: {
        incentiveSentAt: new Date(),
        incentiveMessageId: delivery.messageId || null,
      },
    });
    await transporter.sendMail({
      from,
      to: site.contact.email,
      subject: "New newsletter subscriber",
      text: `${email} confirmed their subscription to the asafarim.com mailing list and received the Vionto architecture guide.`,
    });
  } catch (error) {
    console.warn("[newsletter] Post-delivery bookkeeping failed", error);
  }
}
