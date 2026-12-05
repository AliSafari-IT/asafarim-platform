"use client";
/** The package's sign-in and registration forms, on Testora's own origin (TESTORA_AUTH_MODE=app-auth). */
import { Register, SignIn } from "@asafarim/app-auth/react";

export function AuthForm({ kind, returnTo }: { kind: "signin" | "register"; returnTo: string }) {
  return (
    <div className="app-auth-panel" data-testid={`app-auth-${kind}`}>
      {kind === "signin" ? (
        <SignIn returnTo={returnTo} registerHref="/register" />
      ) : (
        <Register returnTo={returnTo} signInHref="/login" />
      )}
    </div>
  );
}
