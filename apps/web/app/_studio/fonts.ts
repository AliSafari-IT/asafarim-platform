import localFont from "next/font/local";

// Self-hosted from @fontsource-variable/* rather than next/font/google, which
// downloads from Google at build time — a failed fetch on a CI runner broke a
// production deploy. One variable-weight Latin file per family covers every
// weight used here; next/font/local keeps the same CSS-variable API,
// preloading and fallback-metric tuning. Shared by the home, About and Work
// pages so they set the same type.
export const syne = localFont({
  src: "../../node_modules/@fontsource-variable/syne/files/syne-latin-wght-normal.woff2",
  weight: "400 800",
  variable: "--font-syne",
});
export const grotesk = localFont({
  src: "../../node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-grotesk",
});
export const inter = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-inter",
});

/** The three font CSS variables, for a page's root className. */
export const studioFontVars = `${syne.variable} ${grotesk.variable} ${inter.variable}`;
