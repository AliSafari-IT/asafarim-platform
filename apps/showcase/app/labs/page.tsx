import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PageHeader, getPlatformLinks } from "@asafarim/ui";
import {
  resolveLocaleFromCookie,
  getServerTranslator,
} from "@asafarim/shared-i18n/server";
import styles from "./labs.module.css";
import showcaseDictionaries from "../../lib/i18n-dictionaries";

export const metadata: Metadata = { title: "Labs" };

/** The experiments on labs.asafarim.com (apps/labs/lib/experiments/registry.ts). */
const EXPERIMENTS = [
  { slug: "timeline-layout", title: "Timeline Layout Lab", tagline: "One dataset, four layouts." },
  { slug: "ui-playground", title: "ASafariM UI Playground", tagline: "Poke the design tokens." },
  { slug: "ai-eval-explorer", title: "AI Evaluation Explorer", tagline: "Compare model fixture runs." },
  { slug: "prompt-composer", title: "Prompt Composer Lab", tagline: "Blend instructions without prompt soup." },
  { slug: "retrieval-threshold", title: "Retrieval Threshold Studio", tagline: "See what relevance cutoffs actually remove." },
  { slug: "agent-route", title: "Agent Route Sandbox", tagline: "Trace a task through tools and guardrails." },
  { slug: "voice-shape", title: "Voice Shape Lab", tagline: "Sculpt an interface voice as a living waveform." },
  { slug: "context-budget", title: "Context Budget Garden", tagline: "Grow the answer without starving the context." },
];

export default async function LabsPage() {
  const cookieStore = await cookies();
  const locale = resolveLocaleFromCookie(cookieStore.toString());
  const t = getServerTranslator(locale, showcaseDictionaries);
  const { labs } = getPlatformLinks();

  return (
    <>
      <PageHeader
        kicker={t("showcase.labs.kicker")}
        kickerIndex="02"
        title={t("showcase.labs.title")}
        description={t("showcase.labs.description")}
      />
      <ul className={styles.list}>
        {EXPERIMENTS.map((experiment) => (
          <li key={experiment.slug} className={styles.row}>
            <a
              href={`${labs}/experiments/${experiment.slug}`}
              className={styles.link}
              target="_blank"
              rel="noreferrer"
            >
              <span className={styles.name}>{experiment.title}</span>
              <span className={styles.tagline}>{experiment.tagline}</span>
              <span className={styles.open}>{t("showcase.labs.open")} ↗</span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
