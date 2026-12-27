"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn, useSession } from "next-auth/react";
import { Alert, Button, FormRow, Input, Kicker, Label } from "@asafarim/ui";
import { SIGN_IN_ERROR_CODES } from "@asafarim/auth/sign-in-errors";
import { normalizeCallbackUrl } from "@/lib/callback-url";
import { isSecondStepPending, navigateAfterSignIn, secondStepPath } from "./navigate-after-sign-in";
import { GoogleButton } from "./GoogleButton";
import { PasswordField } from "../../_components/PasswordField";
import { MethodTabs, type SignInMethod } from "./MethodTabs";
import { EmailCodeForm } from "./EmailCodeForm";
import {
  AuthCheckpointScene,
  type AuthCheckpointState,
} from "../../_components/AuthCheckpointScene";
import { CheckIcon, LockIcon } from "../../_components/AuthIcons";
import { PrivacyLink, TermsLink } from "../../_components/LegalLinks";
import styles from "./auth.module.css";

function SignInPageContentInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status } = useSession();

  const callbackUrl = normalizeCallbackUrl(searchParams.get("callbackUrl"));
  const urlError = searchParams.get("error");
  // Account linking asks for a fresh password or email-code sign-in; Google does not count there (enforced server-side).
  const credentialReauth = searchParams.get("reauth") === "1";
  const signUpHref = `/sign-up?callbackUrl=${encodeURIComponent(callbackUrl)}`;

  const [method, setMethod] = useState<SignInMethod>("password");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  // The password was right, but the account's address was never confirmed.
  const [needsEmailCode, setNeedsEmailCode] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [sceneState, setSceneState] = useState<AuthCheckpointState>("idle");

  useEffect(() => {
    if (urlError === "CredentialsSignin") {
      setError("Invalid username/email or password.");
      setSceneState("error");
    } else if (urlError === "RegistrationClosed") {
      setError("New account registration is currently closed.");
      setSceneState("error");
    } else if (urlError === "AccessDenied") {
      // A deactivated account, or a failure while loading it (see signIn in @asafarim/auth).
      setError("This account can't sign in. It may be deactivated; contact support.");
      setSceneState("error");
    }
  }, [urlError]);

  const globalDisabled = isLoading || status === "loading";

  async function handleMethodChange(m: SignInMethod) {
    setMethod(m);
    setNeedsEmailCode(false);
    setError("");
    setSceneState("idle");
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsLoading(true);
    setError("");
    setSceneState("checking");
    try {
      const result = await signIn("credentials", {
        identifier,
        password,
        redirect: false,
      });
      if (result?.code === SIGN_IN_ERROR_CODES.EMAIL_UNVERIFIED) {
        setNeedsEmailCode(true);
        setSceneState("idle");
        return;
      }
      if (result?.error) {
        setError(
          result.code === SIGN_IN_ERROR_CODES.TOO_MANY_ATTEMPTS
            ? "Too many failed attempts. Try again in 15 minutes, or sign in with an email code."
            : "Invalid username/email or password."
        );
        setSceneState("error");
        return;
      }
      setSceneState("success");
      navigateAfterSignIn(callbackUrl, router, await isSecondStepPending());
    } catch {
      setError("Something went wrong. Please try again.");
      setSceneState("error");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setIsLoading(true);
    setSceneState("checking");
    await signIn("google", { callbackUrl: secondStepPath(callbackUrl), redirect: true });
  }

  return (
    <div className={styles.screen} data-scene-fullbleed>
      <div className={styles.topRow}>
        <div className={styles.intro}>
          <Kicker index="ID">Authentication</Kicker>
          <h1 style={{ marginBottom: "0.35rem" }}>Sign in to ASafariM</h1>
          <p className="u-muted" style={{ margin: 0 }}>
            New here?{" "}
            <Link
              href={signUpHref}
              style={{ color: "var(--accent)", fontWeight: 600 }}
            >
              Create an account
            </Link>
          </p>

          <ul className={styles.introFeatures}>
            <li className={styles.featureItem}>
              <span className={styles.featureIcon}>
                <CheckIcon />
              </span>
              One identity, every ASafariM app
            </li>
            <li className={styles.featureItem}>
              <span className={styles.featureIcon}>
                <CheckIcon />
              </span>
              Password, Google, or a one-time email code
            </li>
            <li className={styles.featureItem}>
              <span className={styles.featureIcon}>
                <CheckIcon />
              </span>
              Your session follows you across the platform
            </li>
          </ul>

          <p className={styles.introStat}>
            <strong>11 apps</strong> &middot; one sign-in
          </p>
        </div>

        <div className={styles.content}>
          <div className={`ui-card ui-card--elevated ${styles.card}`}>
            <div className={styles.cardHeader}>
              <span className={styles.cardIcon}>
                <LockIcon />
              </span>
              <div>
                <p className={styles.cardEyebrow}>Secure sign-in</p>
                <p className={styles.cardTitle}>Welcome back</p>
              </div>
            </div>

            {error ? <Alert tone="error">{error}</Alert> : null}

            {credentialReauth ? (
              <Alert tone="info">
                To link an account, confirm it&apos;s you with your password or a one-time email code.
              </Alert>
            ) : (
              <>
                <GoogleButton
                  onClick={handleGoogleSignIn}
                  disabled={globalDisabled}
                  label="Continue with Google"
                />
                <p className={styles.legalNote}>
                  By continuing with Google, you agree to our <TermsLink />. Read
                  how we use your data in our <PrivacyLink />.
                </p>

                <div className={styles.divider}>
                  <span className={styles.dividerLabel}>or</span>
                </div>
              </>
            )}

            <MethodTabs
              active={method}
              onChange={handleMethodChange}
              disabled={globalDisabled}
            />

            {needsEmailCode ? (
              <>
                <Alert tone="info">
                  Confirm your email address to finish setting up your account.
                  We&apos;ll send a code to the address you signed up with.
                </Alert>
                <EmailCodeForm
                  callbackUrl={callbackUrl}
                  disabled={globalDisabled}
                  onAuthStateChange={setSceneState}
                  initialEmail={identifier.includes("@") ? identifier.trim() : ""}
                  password={password}
                />
              </>
            ) : method === "password" ? (
              <form onSubmit={handlePasswordSubmit}>
                <div className={styles.formGrid}>
                  <FormRow>
                    <Label htmlFor="identifier">Username or email</Label>
                    <Input
                      id="identifier"
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                    />
                  </FormRow>
                  <PasswordField
                    id="password"
                    label="Password"
                    value={password}
                    onChange={setPassword}
                    autoComplete="current-password"
                    required
                  />
                </div>
                <Button
                  type="submit"
                  disabled={globalDisabled}
                  style={{ width: "100%" }}
                >
                  {isLoading ? "Signing in…" : "Sign in →"}
                </Button>
              </form>
            ) : (
              <EmailCodeForm
                callbackUrl={callbackUrl}
                disabled={globalDisabled}
                onAuthStateChange={setSceneState}
              />
            )}
          </div>
        </div>
      </div>

      <div className={styles.stage}>
        <AuthCheckpointScene state={sceneState} />
      </div>
    </div>
  );
}

export function SignInPageContent() {
  return (
    <Suspense fallback={null}>
      <SignInPageContentInner />
    </Suspense>
  );
}
