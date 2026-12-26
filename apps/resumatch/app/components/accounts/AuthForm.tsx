"use client";

import { Register, SignIn, type UiLocale } from "@asafarim/app-auth/react";

/** The sign-in and registration forms of ResuMatch's own accounts. They talk only to this app's /api/auth. */
export function AuthForm({ kind, returnTo, locale }: { kind: "login" | "register"; returnTo: string; locale: UiLocale }) {
  const query = `?callbackUrl=${encodeURIComponent(returnTo)}`;
  return kind === "login" ? (
    <SignIn returnTo={returnTo} locale={locale} registerHref={`/register${query}`} />
  ) : (
    <Register returnTo={returnTo} locale={locale} signInHref={`/login${query}`} />
  );
}
