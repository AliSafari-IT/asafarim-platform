"use client";

import { useActionState } from "react";
import { Alert, Button, ButtonLink } from "@asafarim/ui";
import {
  confirmNewsletterSubscription,
  type NewsletterConfirmState,
} from "../../_home/newsletter-actions";

export function ConfirmForm({
  token,
  labels,
}: {
  token: string;
  labels: Record<
    "body" | "cta" | "pending" | "done" | "invalid" | "error" | "back",
    string
  >;
}) {
  const initial: NewsletterConfirmState = { status: token ? "idle" : "invalid" };
  const [state, formAction, pending] = useActionState(
    confirmNewsletterSubscription,
    initial,
  );

  if (state.status === "success" || state.status === "invalid") {
    const ok = state.status === "success";
    return (
      <div style={{ display: "grid", gap: "var(--space-4)" }}>
        <Alert tone={ok ? "info" : "error"}>
          {ok ? labels.done : labels.invalid}
        </Alert>
        <div>
          <ButtonLink href="/" variant="secondary">
            {labels.back}
          </ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <form action={formAction} style={{ display: "grid", gap: "var(--space-4)" }}>
      <p style={{ margin: 0 }}>{labels.body}</p>
      <input type="hidden" name="token" value={token} />
      {state.status === "error" && <Alert tone="error">{labels.error}</Alert>}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? labels.pending : labels.cta}
        </Button>
      </div>
    </form>
  );
}
