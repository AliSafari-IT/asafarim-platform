"use client";

import { useState } from "react";
import { Alert, Button } from "@asafarim/ui";

export function SignOutOthersButton() {
  const [state, setState] = useState<"idle" | "working" | "done" | "failed">("idle");

  async function signOutOthers() {
    setState("working");
    try {
      const res = await fetch("/api/profile/sessions", { method: "DELETE" });
      setState(res.ok ? "done" : "failed");
    } catch {
      setState("failed");
    }
  }

  return (
    <div>
      {state === "done" ? <Alert tone="info">Your other devices were signed out.</Alert> : null}
      {state === "failed" ? <Alert tone="error">Something went wrong. Please try again.</Alert> : null}
      <Button type="button" variant="secondary" onClick={signOutOthers} disabled={state === "working"}>
        {state === "working" ? "Signing out…" : "Sign out other devices"}
      </Button>
    </div>
  );
}
