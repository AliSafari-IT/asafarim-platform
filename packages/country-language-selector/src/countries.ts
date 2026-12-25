import type { Locale } from "@asafarim/shared-i18n";

export type CountryCode = "NL" | "BE" | "LU";

export type CountryDefinition = {
  code: CountryCode;
  name: string; // English name
  nativeName: string; // common native label
  flag: string; // emoji flag (fallback)
  flagUrl: string; // flag image, embedded: a flag from another site would send that site every visitor's IP address
  /** Languages offered in this country, ordered by preference. */
  languages: Locale[];
};

/** A three-stripe flag as a data URL. */
function stripes(colours: [string, string, string], direction: "horizontal" | "vertical"): string {
  const bars = colours
    .map((colour, i) =>
      direction === "horizontal"
        ? `<path fill="${colour}" d="M0 ${i * 9}h40v9H0z"/>`
        : `<path fill="${colour}" d="M${i * 13.34} 0h13.34v27H${i * 13.34}z"/>`,
    )
    .join("");
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 27">${bars}</svg>`)}`;
}

/** Benelux country → supported locales. English is always available. */
export const BENELUX_COUNTRIES: Record<CountryCode, CountryDefinition> = {
  NL: {
    code: "NL",
    name: "Netherlands",
    nativeName: "Nederland",
    flag: "🇳🇱",
    flagUrl: stripes(["#ae1c28", "#ffffff", "#21468b"], "horizontal"),
    languages: ["nl-NL", "en"],
  },
  BE: {
    code: "BE",
    name: "Belgium",
    nativeName: "België / Belgique / Belgien",
    flag: "🇧🇪",
    flagUrl: stripes(["#000000", "#fdda25", "#ef3340"], "vertical"),
    languages: ["nl-BE", "fr-BE", "de-BE", "en"],
  },
  LU: {
    code: "LU",
    name: "Luxembourg",
    nativeName: "Luxembourg / Luxemburg",
    flag: "🇱🇺",
    flagUrl: stripes(["#ef3340", "#ffffff", "#00a3e0"], "horizontal"),
    languages: ["lb-LU", "fr-LU", "de-LU", "en"],
  },
};

export const COUNTRY_ORDER: CountryCode[] = ["NL", "BE", "LU"];

/** Human-readable labels for each supported locale. */
export const LOCALE_LABELS: Record<Locale, { short: string; long: string }> = {
  en: { short: "EN", long: "English" },
  "nl-NL": { short: "NL", long: "Nederlands (NL)" },
  "nl-BE": { short: "NL", long: "Nederlands (BE)" },
  "fr-BE": { short: "FR", long: "Français (BE)" },
  "de-BE": { short: "DE", long: "Deutsch (BE)" },
  "fr-LU": { short: "FR", long: "Français (LU)" },
  "de-LU": { short: "DE", long: "Deutsch (LU)" },
  "lb-LU": { short: "LB", long: "Lëtzebuergesch (LU)" },
};

/** Look up the country that a given locale belongs to (or null for `en`). */
export function countryForLocale(locale: Locale): CountryCode | null {
  for (const code of COUNTRY_ORDER) {
    if (BENELUX_COUNTRIES[code].languages.includes(locale) && locale !== "en") {
      return code;
    }
  }
  return null;
}
