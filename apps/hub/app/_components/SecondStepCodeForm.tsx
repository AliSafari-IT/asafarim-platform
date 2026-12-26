"use client";

import { useState } from "react";
import { Alert, Button, FormRow, Input, Label } from "@asafarim/ui";
import { secondStepRequest, type SecondStepAction, type SecondStepResponse } from "../_lib/second-step-request";
import styles from "../settings/settings.module.css";

/** Asks for a code and sends it with the given action. */
export function SecondStepCodeForm({
  action,
  submitLabel,
  allowRecoveryCode = true,
  onDone,
  onCancel,
}: {
  action: SecondStepAction;
  submitLabel: string;
  allowRecoveryCode?: boolean;
  onDone: (response: SecondStepResponse) => void;
  /** Adds a Cancel button, which waits while a code is being checked. */
  onCancel?: () => void;
}) {
  const [code, setCode] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setWorking(true);
    setError("");
    const response = await secondStepRequest(action, code);
    setWorking(false);
    setCode("");
    if (response.error) setError(response.error);
    else onDone(response);
  }

  return (
    <form onSubmit={handleSubmit} className={styles.codeForm}>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <FormRow>
        <Label htmlFor={`second-step-${action}`}>
          {allowRecoveryCode ? "Code from your app, or a recovery code" : "Code from your app"}
        </Label>
        <Input
          id={`second-step-${action}`}
          type="text"
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode={allowRecoveryCode ? "text" : "numeric"}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </FormRow>
      <Button type="submit" disabled={working}>
        {working ? "Checking…" : submitLabel}
      </Button>
      {onCancel ? (
        <Button type="button" variant="secondary" onClick={onCancel} disabled={working}>
          Cancel
        </Button>
      ) : null}
    </form>
  );
}
