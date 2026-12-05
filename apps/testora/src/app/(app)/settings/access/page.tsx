import type { Metadata } from "next";
import Link from "next/link";
import { authMode } from "@/lib/auth";
import { AccessPanel } from "@/components/access/access-panel";

export const metadata: Metadata = { title: "Access · Testora" };

export default function AccessPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Access</h1>
        <p className="text-sm text-muted-foreground">
          Who can run tests and manage Testora. Earlier runs from your ASafariM account?{" "}
          <Link className="underline" href="/settings/account">
            Link it on your account page
          </Link>
          .
        </p>
      </div>
      <AccessPanel section="access" ownAccounts={authMode.kind === "app-auth"} />
    </div>
  );
}
