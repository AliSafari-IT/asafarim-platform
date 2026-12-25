import type { EmailBrand } from "@asafarim/email-templates";

/** Testora's look in a mail: the violet accent of its light theme (@asafarim/ui tokens, data-app="testora"). */
export function testoraEmailBrand(origin: string): EmailBrand {
  return {
    name: "Testora",
    homeUrl: origin,
    colors: {
      primary: "#6d28d9",
      accent: "#0369a1",
      ink: "#131720",
      muted: "#5b6472",
      surface: "#f5f6f9",
      line: "#dde1e8",
      onPrimary: "#ffffff",
      primarySoft: "#efe9fb",
      bandLabel: "#e2d6f8",
    },
    bandLabel: { en: "End-to-end testing" },
    copy: { en: { visit: "Open Testora" } },
  };
}
