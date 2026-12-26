import { createTransport } from "@asafarim/auth/mailer";

/**
 * Tells both addresses that an administrator changed an account's email, so
 * the owner can object. Best effort: the change stands if the mail fails.
 */
export async function notifyEmailChange(change: { from: string; to: string }): Promise<void> {
  try {
    const { transporter, from } = await createTransport({ timeoutMs: 10_000 });
    const messages = [
      {
        to: change.from,
        text: `An administrator changed the email address of your ASafariM account. This address no longer signs in to it.\n\nIf you did not ask for this, reply to this email or use the contact form on asafarim.com.`,
      },
      {
        to: change.to,
        text: `An administrator set this address as the sign-in email of an ASafariM account. Sign in with an email code to confirm it.\n\nIf you do not know this account, you can ignore this email.`,
      },
    ];
    const results = await Promise.allSettled(
      messages.map((message) =>
        transporter.sendMail({ from, subject: "Your ASafariM sign-in email was changed", ...message })
      )
    );
    for (const result of results) {
      if (result.status === "rejected") throw result.reason;
    }
  } catch (error) {
    console.error("[admin] email change notice failed:", error instanceof Error ? error.message : error);
  }
}
