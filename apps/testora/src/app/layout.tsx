import { UmamiScript } from "@asafarim/ui/analytics";
import type { Metadata } from "next";
import { ThemeProvider } from "@asafarim/theme-toggle";
import { EnvironmentBanner, environmentBanner } from "@asafarim/env-banner";
// ThemeScript must come from the /script subpath: the main entry is a client
// boundary ("use client"), which makes React 19 re-create the inline script
// during hydration and refuse to execute it (console error on every page).
import { ThemeScript } from "@asafarim/theme-toggle/script";
// Shared platform design tokens + component styles for the common header.
// Import the token/component sheets only (not the base reset) so testora's
// own Tailwind styling of the tool UI is left intact. globals.css last so its
// rules win on any overlap.
import "@asafarim/ui/styles/tokens.css";
import "@asafarim/ui/styles/components.css";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Testora — E2E test automation",
    template: "%s · Testora",
  },
  description:
    "Define functional requirements, suites, fixtures and cases, run them with TestCafe, and store results in PostgreSQL.",
  // Icons are served as plain static files from public/ and linked via
  // <link> tags in <head> below, NOT via the metadata `icons` field.
  // Next 15 turns metadata icon references into generated /icon.svg/route
  // modules whose prerender is racy under parallel builds
  // ("Cannot find module for page: /icon.svg/route"), which aborts
  // `pnpm dev` at the turbo build step. Manual <link> tags avoid the
  // route generation entirely.
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // The QA copy (qa.testora.cloud, ASAFARIM_ENVIRONMENT=qa) says so in an amber strip along the bottom, linking to
  // testora.cloud; production never sets it and shows nothing. Read per request: QA and production run the same
  // image, and every page under this layout is dynamic (the header reads the session).
  const banner = environmentBanner(process.env, {
    appName: "Testora",
    publicOrigin: process.env.TESTORA_ORIGIN,
    productionUrl: "https://testora.cloud",
  });
  return (
    // Both the platform mood ([data-app="testora"] in tokens.css) and
    // testora's own shadcn palette (globals.css) key off data-theme; the
    // Tailwind config is darkMode:"class", so ThemeScript/ThemeProvider
    // also mirror the theme onto the `dark` class via syncClass. Dark stays
    // the default — suppressHydrationWarning because the no-flash script
    // rewrites both before React hydrates.
    <html lang="en" className="dark" data-theme="dark" suppressHydrationWarning>
      <head>
        <ThemeScript defaultTheme="dark" syncClass="dark" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-icon.png" />
        <UmamiScript app="testora" />
      </head>
      <body data-app="testora">
        <ThemeProvider defaultTheme="dark" syncClass="dark">
          {children}
        </ThemeProvider>
        {banner ? <EnvironmentBanner {...banner} /> : null}
      </body>
    </html>
  );
}
