import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@asafarim/auth";
import { normalizeCallbackUrl } from "@/lib/callback-url";
import { SecondStepPrompt } from "./SecondStepPrompt";
import styles from "../settings/settings.module.css";

export const metadata: Metadata = { title: "Enter your code" };

/**
 * Where an admin enters the code from their authenticator app. Every Google
 * sign-in on Hub comes through here; without a pending step it just goes on.
 */
export default async function SecondStepPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { callbackUrl: raw } = await searchParams;
  const callbackUrl = normalizeCallbackUrl(typeof raw === "string" ? raw : null);
  const session = await requireUser({ callbackUrl });
  if (!session.secondStepPending) redirect(callbackUrl);

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1>Enter your code</h1>
        <p className={styles.sub}>
          Admin access for {session.user.email} needs a code from your authenticator app.
        </p>
      </header>
      <section className={styles.panel}>
        <SecondStepPrompt />
      </section>
    </div>
  );
}
