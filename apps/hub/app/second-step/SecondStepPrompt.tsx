"use client";

import { SecondStepCodeForm } from "../_components/SecondStepCodeForm";
import styles from "../settings/settings.module.css";

export function SecondStepPrompt() {
  return (
    <div className={styles.stepGrid}>
      <SecondStepCodeForm
        action="pass"
        submitLabel="Continue"
        // Nothing is pending any more, so the page itself now goes on to the checked callbackUrl.
        onDone={() => window.location.reload()}
      />
      <p>
        <a href="/dashboard">Continue without admin access</a>
      </p>
    </div>
  );
}
