import "server-only";
import { cookies } from "next/headers";
import { getServerTranslator, resolveLocaleFromCookie } from "@asafarim/shared-i18n/server";
import { authMode } from "./accounts";
import { dictionariesFor } from "./i18n-dictionaries";

/**
 * The active locale (from the shared asafarim-lang cookie) and a translator
 * bound to it, for server components and generateMetadata. Client
 * components use `useTranslation()` from @asafarim/shared-i18n instead.
 */
export async function getTranslator() {
  const locale = resolveLocaleFromCookie((await cookies()).toString());
  return { locale, t: getServerTranslator(locale, dictionariesFor(authMode().kind !== "platform")) };
}

/** For the account packages' own forms, which have these four languages. Locales here are regional: `nl-BE`. */
export function uiLocale(locale: string): "en" | "nl" | "fr" | "de" {
  const language = locale.toLowerCase().split("-")[0];
  return language === "nl" || language === "fr" || language === "de" ? language : "en";
}
