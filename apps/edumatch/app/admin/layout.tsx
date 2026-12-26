import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSession, secondStepUrl } from "@asafarim/auth";
import { getAuthedUser } from "@/lib/server/auth";
import { isAdmin } from "@/lib/server/profiles";
import { AdminShell } from "./AdminShell";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await getAuthedUser();
  const portalUrl = process.env.PORTAL_URL || "https://portal.asafarim.com";

  if (!user) {
    redirect(`${portalUrl}/sign-in`);
  }

  if (!isAdmin(user)) {
    if ((await getSession())?.secondStepPending) {
      redirect(secondStepUrl(`${process.env.NEXT_PUBLIC_EDUMATCH_URL ?? "http://localhost:3009"}/admin`));
    }
    redirect("/");
  }

  return (
    <AdminShell userEmail={user.email} userRoles={user.roles}>
      {children}
    </AdminShell>
  );
}
