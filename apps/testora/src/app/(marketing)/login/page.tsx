import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { auth, authMode } from "@/lib/auth";
import { safeCallbackPath } from "@/lib/auth/mode";
import { AuthForm } from "@/components/app-auth/auth-form";

export const metadata: Metadata = { title: "Sign in · Testora", robots: { index: false } };

/**
 * Testora's own sign-in page (TESTORA_AUTH_MODE=app-auth): e-mail code or passkey, on this origin.
 * Other modes sign in elsewhere, so the page doesn't exist there.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ returnTo?: string }> }) {
  if (authMode.kind !== "app-auth") notFound();
  const raw = (await searchParams).returnTo;
  const returnTo = raw ? safeCallbackPath(raw) : "/dashboard";
  if ((await auth())?.user) redirect(returnTo);
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <AuthForm kind="signin" returnTo={returnTo} />
    </main>
  );
}
