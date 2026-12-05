"use client";
/**
 * Passkeys and "sign out everywhere" for a Testora account (TESTORA_AUTH_MODE=app-auth). The UI is the package's,
 * talking only to Testora's own /api/auth; the look comes from the `.app-auth-*` rules in globals.css.
 */
import { Passkeys, SignOut } from "@asafarim/app-auth/react";

export function AccountSecurity() {
  return (
    <section className="app-auth-panel flex flex-col gap-4" aria-labelledby="security-title" data-testid="account-security">
      <h2 id="security-title" className="text-lg font-semibold">
        Sign-in and security
      </h2>
      <p className="text-sm text-muted-foreground">
        Passkeys sign you in to Testora without a code. Adding or removing one needs a sign-in from the last 5 minutes.
      </p>
      <Passkeys />
      <div>
        <SignOut everywhere afterSignOut="/" />
      </div>
    </section>
  );
}
