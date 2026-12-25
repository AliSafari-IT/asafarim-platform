import type { EmailBrand } from "@asafarim/email-templates";

/**
 * ResuMatch's look in a mail, from the "Signal" mood in @asafarim/ui's tokens
 * (deep slate, indigo). The amber of the app is left out on purpose: in
 * ResuMatch it means "this needs your judgement", never decoration.
 */
export function resumatchEmailBrand(appUrl: string): EmailBrand {
  return {
    name: "ResuMatch",
    homeUrl: appUrl,
    colors: {
      primary: "#4a54d8",
      accent: "#8b93ff",
      ink: "#131722",
      muted: "#596072",
      surface: "#f7f8fa",
      line: "#dde1e8",
      onPrimary: "#ffffff",
      primarySoft: "#ecedfb",
      bandLabel: "#d6d9f7",
    },
    bandLabel: { en: "Tailored CVs", nl: "Cv’s op maat", fr: "CV sur mesure", de: "Lebensläufe nach Maß" },
    copy: {
      en: { visit: "Open ResuMatch" },
      nl: { visit: "ResuMatch openen" },
      fr: { visit: "Ouvrir ResuMatch" },
      de: { visit: "ResuMatch öffnen" },
    },
  };
}
