import type { Metadata } from "next";
import { pool } from "@/db/client";
import { authMode } from "@/lib/auth";
import { adminExists } from "@/lib/access/store";
import { BootstrapForm } from "@/components/access/access-panel";

export const metadata: Metadata = { title: "Set up the first admin · Testora" };
export const dynamic = "force-dynamic";

/**
 * Owner-only first-admin bootstrap: the code comes from `access:bootstrap` on the server; whoever enters it here, in
 * their own signed-in session, becomes superadmin. Works only while Testora has no admin.
 */
export default async function BootstrapPage() {
  const available = (authMode.kind === "oidc" || authMode.kind === "app-auth") && !(await adminExists(pool));
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">Set up the first admin</h1>
      {available ? (
        <>
          <p className="text-sm text-muted-foreground">
            For the owner only. Run <code>access:bootstrap</code> on the server, then enter the code it printed. You
            become superadmin; the code works once and for 15 minutes.
          </p>
          <BootstrapForm />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Testora already has an admin. Ask them for an invite.</p>
      )}
    </div>
  );
}
