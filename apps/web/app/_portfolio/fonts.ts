import localFont from "next/font/local";

// Self-hosted for the same reason as app/_studio/fonts.ts: no font download
// at build time. Inter sets the interface, Source Serif 4 the headings and
// publication titles; app/theme.css maps them to the design tokens.
const inter = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-inter",
});
const sourceSerif = localFont({
  src: "../../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2",
  weight: "200 900",
  variable: "--font-source-serif",
});

export const portfolioFontVars = `${inter.variable} ${sourceSerif.variable}`;
