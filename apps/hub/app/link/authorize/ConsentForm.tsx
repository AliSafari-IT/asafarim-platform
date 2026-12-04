"use client";

import { useEffect, useState } from "react";
import { Button } from "@asafarim/ui";

/**
 * The consent POST carries Hub's Auth.js CSRF token (fetched from /api/auth/csrf, which also sets its cookie);
 * /api/link/consent verifies it against that cookie.
 */
export function ConsentForm(props: { clientId: string; state: string; codeChallenge: string; clientName: string }) {
  const [csrf, setCsrf] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/auth/csrf", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { csrfToken?: string }) => setCsrf(d.csrfToken ?? null))
      .catch(() => setCsrf(null));
  }, []);
  return (
    <form method="post" action="/api/link/consent" style={{ display: "flex", gap: "0.75rem", marginTop: "1.5rem" }}>
      <input type="hidden" name="client_id" value={props.clientId} />
      <input type="hidden" name="state" value={props.state} />
      <input type="hidden" name="code_challenge" value={props.codeChallenge} />
      <input type="hidden" name="code_challenge_method" value="S256" />
      <input type="hidden" name="csrfToken" value={csrf ?? ""} />
      <Button type="submit" name="decision" value="allow" disabled={!csrf} data-testid="link-allow">
        Link to {props.clientName}
      </Button>
      <Button type="submit" name="decision" value="deny" variant="secondary" disabled={!csrf}>
        Cancel
      </Button>
    </form>
  );
}
