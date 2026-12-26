"use client";

import { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button } from "@asafarim/ui";
import { SecondStepCodeForm } from "../../_components/SecondStepCodeForm";
import { secondStepRequest } from "../../_lib/second-step-request";
import styles from "../settings.module.css";

type View =
  | { name: "overview"; notice?: string }
  | { name: "setup"; secret: string; qr: string }
  | { name: "codes"; codes: string[] }
  | { name: "renew" }
  | { name: "remove" };

export function SecondStepSettings({ on, recoveryCodesLeft }: { on: boolean; recoveryCodesLeft: number }) {
  const router = useRouter();
  const [view, setView] = useState<View>({ name: "overview" });
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setWorking(true);
    setError("");
    const { error: failed, secret, qr } = await secondStepRequest("start");
    setWorking(false);
    if (failed || !secret || !qr) setError(failed ?? "Something went wrong. Please try again.");
    else setView({ name: "setup", secret, qr });
  }

  function showCodes(codes: string[] | undefined) {
    setView({ name: "codes", codes: codes ?? [] });
  }

  /** Not before the recovery codes are saved: a refresh may lead to the sign-in page. */
  function backToOverview(notice?: string) {
    startTransition(() => {
      router.refresh();
      setView({ name: "overview", notice });
    });
  }

  const cancel = () => setView({ name: "overview" });

  switch (view.name) {
    case "setup":
      return (
        <div className={styles.stepSetup}>
          <div className={styles.qr}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL */}
            <img src={view.qr} alt="QR code for your authenticator app" />
          </div>
          <div className={`${styles.stepGrid} ${styles.stepText}`}>
            <p>
              Scan this with an authenticator app such as Google Authenticator, Microsoft Authenticator or
              1Password. Then enter the 6-digit code it shows. Nothing changes until that code is accepted.
            </p>
            <p>
              Can’t scan? Type this key into the app:
              <br />
              <span className={styles.secret}>{view.secret.match(/.{1,4}/g)?.join(" ")}</span>
            </p>
            <SecondStepCodeForm
              action="confirm"
              submitLabel="Turn on"
              allowRecoveryCode={false}
              onDone={({ recoveryCodes }) => showCodes(recoveryCodes)}
              onCancel={cancel}
            />
          </div>
        </div>
      );

    case "codes":
      return <RecoveryCodes codes={view.codes} onDone={() => backToOverview()} />;

    case "renew":
      return (
        <div className={styles.stepGrid}>
          <p>You’ll get ten new recovery codes. The old ones stop working.</p>
          <SecondStepCodeForm
            action="renew-recovery-codes"
            submitLabel="Make new codes"
            onCancel={cancel}
            onDone={({ recoveryCodes }) => showCodes(recoveryCodes)}
          />
        </div>
      );

    case "remove":
      return (
        <div className={styles.stepGrid}>
          <p>Admin access will no longer ask for a code. Your recovery codes stop working too.</p>
          <SecondStepCodeForm
            action="remove"
            submitLabel="Turn off"
            onCancel={cancel}
            onDone={() => backToOverview("The second sign-in step is off.")}
          />
        </div>
      );

    default:
      return (
        <div className={styles.stepGrid}>
          {error ? <Alert tone="error">{error}</Alert> : null}
          {view.notice ? <Alert tone="info">{view.notice}</Alert> : null}
          {on ? (
            <>
              <p>
                You have {recoveryCodesLeft} unused recovery {recoveryCodesLeft === 1 ? "code" : "codes"} for when
                you don’t have your phone.
              </p>
              <div className={styles.stepActions}>
                <Button type="button" variant="secondary" onClick={() => setView({ name: "renew" })}>
                  Make new recovery codes
                </Button>
                <Button type="button" variant="secondary" onClick={() => setView({ name: "remove" })}>
                  Turn off
                </Button>
              </div>
            </>
          ) : (
            <>
              <p>
                Without it, anyone who gets into your email or Google account also gets your admin access. You’ll
                need your phone; it takes about two minutes.
              </p>
              <Button type="button" onClick={start} disabled={working}>
                {working ? "Starting…" : "Set up"}
              </Button>
            </>
          )}
        </div>
      );
  }
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `ASafariM recovery codes\nEach code works once, instead of a code from your authenticator app.\n\n${codes.join("\n")}\n`;

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "asafarim-recovery-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className={styles.stepGrid}>
      <Alert tone="info">
        Save these recovery codes now: they are shown only once. Print them or keep them in a password manager, not
        only on your phone. Each works once.
      </Alert>
      <ul className={styles.codes}>
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className={styles.stepActions}>
        <Button type="button" onClick={download}>
          Download
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          I’ve saved them
        </Button>
      </div>
    </div>
  );
}
