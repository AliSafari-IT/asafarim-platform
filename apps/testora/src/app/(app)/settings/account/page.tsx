import type { Metadata } from "next";
import { AccessPanel } from "@/components/access/access-panel";
import { AccountSecurity } from "@/components/app-auth/account-security";
import { authMode } from "@/lib/auth";

export const metadata: Metadata = { title: "Account · Testora" };

const OUTCOMES: Record<string, string> = {
  done: "Your earlier account is linked. Its runs and apps count as yours again.",
  cancelled: "Linking was cancelled.",
  refused: "That account could not be linked: it, or this account, is already linked.",
  failed: "Linking did not complete. Start again from this page.",
  retry: "Hub could not be reached. Try again in a moment.",
  signin: "Sign in first, then start linking from this page.",
  unavailable: "Linking an earlier account is not available.",
};

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ link?: string }> }) {
  const { link } = await searchParams;
  const outcome = link ? OUTCOMES[link] : undefined;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">Account</h1>
      {outcome ? (
        <p role="status" className="text-sm" data-testid="link-outcome">
          {outcome}
        </p>
      ) : null}
      {authMode.kind === "app-auth" ? <AccountSecurity /> : null}
      <AccessPanel section="account" ownAccounts={authMode.kind === "app-auth"} />
    </div>
  );
}
