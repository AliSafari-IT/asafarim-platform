import { cookies } from "next/headers";
import { getServerTranslator, resolveLocaleFromCookie } from "@asafarim/shared-i18n/server";
import webDictionaries from "./i18n-dictionaries";

/** Translator for the visitor's language, from the shared locale cookie. */
export async function getTranslator() {
  const cookieStore = await cookies();
  return getServerTranslator(resolveLocaleFromCookie(cookieStore.toString()), webDictionaries);
}

/** For the pages whose body is English only, so one page never mixes languages. */
export const english = getServerTranslator("en", webDictionaries);
