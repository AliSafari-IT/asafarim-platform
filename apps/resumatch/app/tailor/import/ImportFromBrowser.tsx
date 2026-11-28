"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslation } from "@asafarim/shared-i18n";
import { Alert } from "@asafarim/ui";
import { buildBookmarklet, READY_MESSAGE, readPageMessage } from "../../../lib/tailoring/browserImport";

/** How long to wait for the job page to answer before showing the setup help. */
const WAIT_FOR_PAGE_MS = 8_000;

type ImportState =
  | { kind: "waiting" }
  | { kind: "reading" }
  | { kind: "failed"; reasonCode: string }
  | { kind: "setup"; noAnswer: boolean };

export function ImportFromBrowser() {
  const { t } = useTranslation();
  const router = useRouter();
  const [state, setState] = useState<ImportState>({ kind: "waiting" });
  const bookmarkletRef = useRef<HTMLAnchorElement>(null);
  const handled = useRef(false);

  useEffect(() => {
    const opener = window.opener as Window | null;
    if (!opener) {
      setState({ kind: "setup", noAnswer: false });
      return;
    }

    async function send(page: { url: string; html: string }) {
      setState({ kind: "reading" });
      try {
        const res = await fetch("/api/tailor/import-page", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: page.url, html: page.html }),
        });
        const json = (await res.json().catch(() => null)) as { id?: string; reasonCode?: string } | null;
        if (res.ok && json?.id) {
          router.replace(`/tailor?draft=${encodeURIComponent(json.id)}#tailor-flow`);
          return;
        }
        setState({ kind: "failed", reasonCode: json?.reasonCode ?? "default" });
      } catch {
        setState({ kind: "failed", reasonCode: "NETWORK_ERROR" });
      }
    }

    function onMessage(event: MessageEvent) {
      if (handled.current || event.source !== opener) return;
      const page = readPageMessage(event.data, event.origin);
      if (!page) return;
      handled.current = true;
      void send(page);
    }

    window.addEventListener("message", onMessage);
    // Carries no data, so any origin may hear it; the page itself only
    // answers to this origin (see buildBookmarklet).
    opener.postMessage({ type: READY_MESSAGE }, "*");
    const timer = window.setTimeout(() => {
      if (!handled.current) setState({ kind: "setup", noAnswer: true });
    }, WAIT_FOR_PAGE_MS);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(timer);
    };
  }, [router]);

  // React refuses `javascript:` URLs in props, so the href is set directly.
  useEffect(() => {
    bookmarkletRef.current?.setAttribute("href", buildBookmarklet(window.location.origin));
  }, [state.kind]);

  return (
    <section className="rx-panel">
      <h1 className="rx-panel__title">{t("resumatch.browserImport.title")}</h1>

      {state.kind === "waiting" || state.kind === "reading" ? (
        <p className="rx-panel__sub" role="status">
          {t(state.kind === "waiting" ? "resumatch.browserImport.waiting" : "resumatch.browserImport.reading")}
        </p>
      ) : null}

      {state.kind === "failed" ? (
        <Alert tone="warning">
          {t(state.reasonCode === "NO_READABLE_TEXT" ? "resumatch.browserImport.failed.NO_READABLE_TEXT" : "resumatch.browserImport.failed.default")}
        </Alert>
      ) : null}

      {state.kind === "setup" ? (
        <>
          {state.noAnswer ? <Alert tone="warning">{t("resumatch.browserImport.noAnswer")}</Alert> : null}
          <p className="rx-panel__sub">{t("resumatch.browserImport.setup.lead")}</p>
          <p>
            {/* Dragged to the bookmarks bar, never clicked here. */}
            <a
              ref={bookmarkletRef}
              className="rx-btn rx-btn--primary"
              onClick={(event) => event.preventDefault()}
              draggable
            >
              {t("resumatch.browserImport.setup.button")}
            </a>
          </p>
          <ol>
            <li>{t("resumatch.browserImport.setup.step1")}</li>
            <li>{t("resumatch.browserImport.setup.step2")}</li>
            <li>{t("resumatch.browserImport.setup.step3")}</li>
          </ol>
          <p className="rx-panel__sub">{t("resumatch.browserImport.setup.privacy")}</p>
        </>
      ) : null}

      <p>
        <Link href="/tailor" className="rx-link">
          {t("resumatch.browserImport.back")}
        </Link>
      </p>
    </section>
  );
}
