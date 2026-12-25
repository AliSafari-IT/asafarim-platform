import type { ReactNode } from "react";
import type { ProjectSlug } from "../projects/data";
import styles from "./plate.module.css";

/**
 * One small line drawing per piece, showing what the app does rather than its
 * initials. Lines use the muted ink; the `hot` class marks the one part of
 * each drawing that carries the idea, in the accent colour.
 * Typed by slug, so a piece cannot be hung without a plate.
 */
const PLATES: Record<ProjectSlug, ReactNode> = {
  // Photos become a film strip.
  vionto: (
    <>
      <rect x="18" y="26" width="34" height="26" rx="2" transform="rotate(-8 35 39)" />
      <rect x="26" y="38" width="34" height="26" rx="2" transform="rotate(5 43 51)" />
      <path d="M70 45h10m-4-4 4 4-4 4" />
      <rect x="90" y="22" width="52" height="46" rx="3" />
      <path d="M90 31h52M90 59h52M100 22v9m11-9v9m11-9v9m11-9v9M100 59v9m11-9v9m11-9v9m11-9v9" />
      <path className={styles.hotFill} d="m112 38 12 7-12 7z" />
    </>
  ),
  timelineai: (
    <>
      <path d="M14 45h132" />
      <path d="M34 45V28m28 17v17m28-17V28m28 17v17" />
      <rect x="22" y="16" width="24" height="12" rx="2" />
      <rect x="50" y="62" width="24" height="12" rx="2" />
      <rect x="106" y="62" width="24" height="12" rx="2" />
      <circle cx="34" cy="45" r="3" />
      <circle cx="62" cy="45" r="3" />
      <circle cx="118" cy="45" r="3" />
      <rect className={styles.hot} x="76" y="16" width="28" height="12" rx="2" />
      <circle className={styles.hotFill} cx="90" cy="45" r="4" />
    </>
  ),
  "tasks-ai": (
    <>
      <path d="M58 16v58M102 16v58" />
      <rect x="20" y="20" width="28" height="13" rx="2" />
      <rect x="20" y="39" width="28" height="13" rx="2" />
      <rect x="20" y="58" width="28" height="13" rx="2" />
      <rect x="66" y="20" width="28" height="13" rx="2" />
      <path strokeDasharray="3 3" d="M66 41h28v13H66z" />
      <rect className={styles.hot} x="110" y="20" width="28" height="13" rx="2" />
      <path className={styles.hot} d="m119 26 4 4 7-7M95 47c14 0 22-4 28-11" />
    </>
  ),
  resumatch: (
    <>
      <rect x="26" y="14" width="44" height="62" rx="3" />
      <circle cx="38" cy="27" r="5" />
      <path d="M48 24h14M48 30h9M34 42h28M34 50h28M34 58h20M34 66h24" />
      <rect x="92" y="22" width="42" height="46" rx="3" />
      <path d="M100 32h18M100 58h22" />
      <path className={styles.hot} d="M100 41h26M100 49h20M62 42c14 0 18-1 30-1M62 50c12 0 18-1 30-1" />
    </>
  ),
  appbuilder: (
    <>
      <rect x="46" y="16" width="68" height="58" rx="3" />
      <path d="M46 27h68" />
      <rect x="53" y="34" width="16" height="33" rx="2" />
      <rect x="75" y="52" width="32" height="15" rx="2" />
      <path strokeDasharray="3 3" d="M75 34h32v12H75z" />
      <rect className={styles.hot} x="98" y="28" width="32" height="12" rx="2" transform="rotate(9 114 34)" />
    </>
  ),
  "ai-workbench": (
    <>
      <path d="M22 24h44M22 34h36M22 44h44M22 54h30M22 64h40" />
      <path className={styles.hot} d="M66 34h22M66 54h22" />
      <circle className={styles.hotFill} cx="62" cy="34" r="2.5" />
      <circle className={styles.hotFill} cx="58" cy="54" r="2.5" />
      <rect x="90" y="24" width="48" height="19" rx="3" />
      <rect x="90" y="47" width="48" height="19" rx="3" />
      <path d="M98 31h30M98 37h18M98 54h30M98 60h22" />
    </>
  ),
  // Two sides, one best match.
  edumatch: (
    <>
      <path d="M50 22 110 45M50 45l60-23M50 68l60-23M50 68h60" strokeDasharray="2 4" />
      <circle cx="44" cy="22" r="6" />
      <circle cx="44" cy="68" r="6" />
      <circle cx="116" cy="22" r="6" />
      <circle cx="116" cy="45" r="6" />
      <path className={styles.hot} d="M50 47 110 66" />
      <circle className={styles.hotFill} cx="44" cy="45" r="6" />
      <circle className={styles.hotFill} cx="116" cy="68" r="6" />
    </>
  ),
  // A phone, and learning in bites.
  breinhap: (
    <>
      <rect x="58" y="10" width="44" height="70" rx="7" />
      <path d="M75 16h10" />
      <path className={styles.hot} d="M91 38a14 14 0 1 1-9-8 5 5 0 0 0 5 6 5 5 0 0 0 4 2z" />
      <path d="M66 62h28M66 69h18" />
      <circle className={styles.hotFill} cx="98" cy="27" r="1.6" />
    </>
  ),
  knowledge: (
    <>
      <path d="M80 26c-12-8-28-9-44-6v46c16-3 32-2 44 6 12-8 28-9 44-6V20c-16-3-32-2-44 6z" />
      <path d="M80 26v46M45 32c9-1 17 0 26 4M45 43c9-1 17 0 26 4M89 47c9-4 17-5 26-4M89 58c9-4 17-5 26-4" />
      <path className={styles.hot} d="M89 36c9-4 17-5 26-4" />
    </>
  ),
  // A river in its valley, with the flooded extent and a gauge.
  rffm: (
    <>
      <path d="M10 22c30-10 44 10 70 4s40-16 70-8M10 74c26-8 44 6 72 0s42-10 68-4" />
      <path d="M10 33c28-8 46 10 72 4s40-14 68-7M10 64c26-7 46 5 72 0s42-10 68-5" />
      <path className={styles.hotWash} d="M10 42c28-6 48 8 74 3s40-11 66-6v13c-26-5-40 4-66 7s-48-7-74-3z" />
      <path className={styles.hot} d="M10 49c28-6 48 8 74 3s40-11 66-6" />
      <path d="M96 49V24" />
      <path d="M92 24h8" />
    </>
  ),
  "igs-pharma": (
    <>
      <path d="M44 34h58l-7 28H53z" />
      <path d="M44 34 40 22H28" />
      <circle cx="60" cy="71" r="4" />
      <circle cx="88" cy="71" r="4" />
      <path className={styles.hot} d="M69 40h8v5h5v8h-5v5h-8v-5h-5v-8h5z" />
      <rect x="112" y="24" width="20" height="10" rx="5" transform="rotate(-35 122 29)" />
      <path d="m119 25 6 8" />
    </>
  ),
  "smart-operations": (
    <>
      <path d="M24 60a26 26 0 0 1 52 0" />
      <path className={styles.hot} d="M50 60 64 43" />
      <circle className={styles.hotFill} cx="50" cy="60" r="3" />
      <path d="M90 22v46h50" />
      <path d="M99 68V52m10 16V44m10 24V49m10 19V34" />
      <path className={styles.hot} d="m99 44 10-8 10 5 12-17" />
    </>
  ),
  // Apps plugging into one base.
  os: (
    <>
      <path d="M24 62 80 78l56-16M24 62l56-15 56 15" />
      <rect x="38" y="20" width="20" height="16" rx="2" />
      <rect x="102" y="20" width="20" height="16" rx="2" />
      <path d="M48 36v19M112 36v19" />
      <rect className={styles.hot} x="70" y="12" width="20" height="16" rx="2" />
      <path className={styles.hot} d="M80 28v19" />
      <circle className={styles.hotFill} cx="80" cy="47" r="2.5" />
    </>
  ),
  // One key, many doors.
  hub: (
    <>
      <path d="M80 45 38 22M80 45 32 45M80 45 38 68M80 45l42-23M80 45h48M80 45l42 23" />
      <g className={styles.solid}>
        <rect x="26" y="15" width="14" height="14" rx="3" />
        <rect x="20" y="38" width="14" height="14" rx="3" />
        <rect x="26" y="61" width="14" height="14" rx="3" />
        <rect x="120" y="15" width="14" height="14" rx="3" />
        <rect x="126" y="38" width="14" height="14" rx="3" />
        <rect x="120" y="61" width="14" height="14" rx="3" />
        <circle className={styles.hot} cx="80" cy="45" r="16" />
      </g>
      <circle className={styles.hot} cx="80" cy="41" r="4" />
      <path className={styles.hot} d="M80 45v8" />
    </>
  ),
  testora: (
    <>
      <rect x="24" y="16" width="112" height="58" rx="3" />
      <path d="M24 27h112M30 21.5h1m4 0h1m4 0h1" />
      <path className={styles.hot} d="m34 38 3 3 6-6M34 51l3 3 6-6" />
      <path d="M52 38h36M52 51h28M52 64h32M35 61l6 6m0-6-6 6" />
      <path d="M104 40v22l6-5 4 8 4-2-4-8h7z" />
    </>
  ),
  devtools: (
    <>
      <path d="m56 29 24-12 24 12v29L80 71 56 58z" />
      <path d="m56 29 24 12 24-12M80 41v30M68 23l24 12" />
      <path className={styles.hot} d="m30 34-11 11 11 11M130 34l11 11-11 11" />
    </>
  ),
  labs: (
    <>
      <path d="M72 14h16M75 14v22L54 70a5 5 0 0 0 4 7h44a5 5 0 0 0 4-7L85 36V14" />
      <path className={styles.hotWash} d="M66 52h28l12 18a5 5 0 0 1-4 7H58a5 5 0 0 1-4-7z" />
      <path className={styles.hot} d="M65 52c6-3 10 3 15 0s9-3 15 0" />
      <circle className={styles.hot} cx="76" cy="64" r="3" />
      <circle className={styles.hot} cx="87" cy="69" r="2" />
      <circle cx="110" cy="26" r="3" />
      <circle cx="118" cy="16" r="2" />
    </>
  ),
  "ai-eval": (
    <>
      <path d="M30 18v56" />
      <path d="M30 28h62M30 41h84M30 54h48M30 67h70" strokeWidth="5" opacity="0.45" />
      <path className={styles.hot} d="M30 41h84" strokeWidth="5" />
      <path strokeDasharray="3 3" d="M104 16v58" />
      <path className={styles.hot} d="m122 41 4 4 8-9" />
    </>
  ),
};

export function AppPlate({ slug, className }: { slug: ProjectSlug; className?: string }) {
  return (
    <svg
      className={className ? `${styles.plate} ${className}` : styles.plate}
      viewBox="0 0 160 90"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {PLATES[slug]}
    </svg>
  );
}
