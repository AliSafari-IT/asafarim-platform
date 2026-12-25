import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmailTemplatesAdmin } from "@asafarim/email-templates/react";
import "@asafarim/email-templates/styles.css";
import { auth } from "@/lib/auth";
import { EMAIL_ADMIN_API_BASE, emailAdminActor } from "@/lib/system-email/admin-access";

export const metadata: Metadata = { title: "E-mails · Testora", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * Admin page: the e-mails Testora sends by itself (welcome, role request
 * decided, test run finished), their words, and whether each is on.
 * Anyone who isn't an admin gets a 404.
 */
export default async function EmailsPage() {
  if (!emailAdminActor(await auth())) notFound();
  return (
    <div className="testora-emails mx-auto flex max-w-5xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">E-mails</h1>
        <p className="text-sm text-muted-foreground">
          The e-mails Testora sends by itself. They go only to Testora accounts, at the address the person signs in
          with; switch one off and it stops at once.
        </p>
      </div>
      <EmailTemplatesAdmin apiBase={EMAIL_ADMIN_API_BASE} />
    </div>
  );
}
