import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { auth, signOut, getAppSwitcherApps } from "@asafarim/auth";
import { I18nProvider } from "@asafarim/shared-i18n";
import {
  resolveLocaleFromCookie,
  getServerTranslator,
} from "@asafarim/shared-i18n/server";
import webDictionaries from "../lib/i18n-dictionaries";
import { CountryLanguageSelector } from "@asafarim/country-language-selector";
import { ThemeProvider, ThemeToggle } from "@asafarim/theme-toggle";
import { ThemeScript } from "@asafarim/theme-toggle/script";
import {
  AppShell,
  AppSwitcher,
  LogoMark,
  appSwitcherLabelsFrom,
  Button,
  ButtonLink,
  TopNav,
  UserMenu,
  getPlatformLinks,
  toAppSwitcherLinks,
} from "@asafarim/ui";
import { AppDock } from "@asafarim/app-dock";
import { dockGroups } from "../content/dock";
import { person } from "../content/profile";
import { site } from "../content/site";
import { footerNavItems, primaryNavItems } from "../lib/nav";
import { hasListedTools } from "../lib/tools/catalogue";
import { umamiConfig } from "@asafarim/ui/analytics";
import { consentConfig } from "@asafarim/gdpr-be/consent";
import { CookieSettingsButton, GdprConsent } from "@asafarim/gdpr-be/react";
import { gdpr, legalLanguage } from "../content/gdpr";
import { ConsentedAnalytics } from "../components/ConsentedAnalytics";
import "@asafarim/ui/styles.css";
import "@asafarim/country-language-selector/styles.css";
import "@asafarim/app-dock/styles.css";
import { portfolioFontVars } from "./_portfolio/fonts";
import "./theme.css";

const links = getPlatformLinks();
const siteUrl = links.web;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: site.title,
    template: `%s | ${person.name}`,
  },
  description: site.description,
  alternates: { canonical: "/" },
  icons: { icon: "/favicon.svg?v=3" },
  openGraph: {
    siteName: site.name,
    title: site.title,
    description: site.description,
    url: siteUrl,
    type: "profile",
    locale: "en_US",
    images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: site.title,
    description: site.description,
    images: ["/twitter-image"],
  },
};

/** Only what the banner needs: the full config also describes our security measures. */
const consent = consentConfig(gdpr);

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: site.studio.name,
  description: site.studio.jobTitle,
  url: `${siteUrl}/studio`,
  founder: { "@type": "Person", "@id": `${siteUrl}/#person`, name: person.shortName },
  sameAs: [person.links.github],
  address: {
    "@type": "PostalAddress",
    addressLocality: "Hasselt",
    addressCountry: "BE",
  },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  const cookieStore = await cookies();
  const initialLocale = resolveLocaleFromCookie(cookieStore.toString());
  const t = getServerTranslator(initialLocale, webDictionaries);

  return (
    <html lang={initialLocale} suppressHydrationWarning>
      <head>
        <ThemeScript defaultTheme="light" />
        <script
          type="application/ld+json"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
      </head>
      <body data-app="web" className={portfolioFontVars}>
        <I18nProvider initialLocale={initialLocale}>
        <ThemeProvider defaultTheme="light">
        <GdprConsent config={consent} language={legalLanguage(initialLocale)}>
        <ConsentedAnalytics umami={umamiConfig("web")} />
        <AppShell
          product="Digital"
          brand={
            <>
              <LogoMark accent />
              <span className="ui-wordmark web-brand">
                <span className="ui-wordmark__name">{person.name}</span>
                <span className="web-brand__studio">{site.studio.name}</span>
              </span>
            </>
          }
          nav={<TopNav items={primaryNavItems(t)} />}
          sideNav={<AppDock groups={dockGroups(t)} label={t("web.dock.label")} skipLabel={t("web.dock.skip")} />}
          tagline={t("web.portfolio.footer.tagline")}
          user={
            <>
              <ThemeToggle />
              <CountryLanguageSelector lockCountry="BE" />
              {/* Visitors find every app on /studio; the launcher is for signed-in users. */}
              {session?.user ? (
                <AppSwitcher
                  links={toAppSwitcherLinks(
                    getAppSwitcherApps("web", {
                      roles: session.user.roles ?? [],
                      authenticated: true,
                    }),
                    links
                  )}
                  labels={appSwitcherLabelsFrom(t)}
                />
              ) : null}
              {session?.user ? (
                <UserMenu
                  name={session.user.name}
                  email={session.user.email}
                  image={session.user.image}
                  roles={session.user.roles}
                  profileHref={`${links.hub}/profile`}
                >
                  <form
                    action={async () => {
                      "use server";
                      await signOut({ redirectTo: "/" });
                    }}
                  >
                    <Button type="submit" variant="secondary" size="sm">
                      {t("common.signOut")}
                    </Button>
                  </form>
                </UserMenu>
              ) : (
                <ButtonLink
                  href={`${links.hub}/sign-in?callbackUrl=${encodeURIComponent(`${links.web}/`)}`}
                  size="sm"
                  variant="ghost"
                >
                  {t("common.signIn")}
                </ButtonLink>
              )}
            </>
          }
          footerMeta={`© ${new Date().getFullYear()}`}
          footer={
            <nav aria-label="Footer" className="web-footer-nav">
              {footerNavItems(t, { showTools: hasListedTools() }).map((item) => (
                <a key={item.href} href={item.href}>{item.label}</a>
              ))}
              <CookieSettingsButton className="web-footer-button">{t("web.nav.cookieSettings")}</CookieSettingsButton>
              <a href={person.links.linkedin} target="_blank" rel="noreferrer">LinkedIn</a>
              <a href={person.links.github} target="_blank" rel="noreferrer">GitHub</a>
            </nav>
          }
        >
          {children}
        </AppShell>
        </GdprConsent>
        </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
