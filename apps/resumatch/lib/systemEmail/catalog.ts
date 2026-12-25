import { defineEmailCatalog } from "@asafarim/email-templates";

/**
 * ResuMatch's automatic e-mails (the ones the app sends by itself), from the
 * shared @asafarim/email-templates package. Staff edit their words in
 * /admin/emails; the starter words below are sent until someone saves a
 * template.
 *
 * Not here, on purpose: the application e-mail a candidate sends to a
 * recruiter (lib/applicationEmail). Those are the candidate's own words, as
 * plain text, and never pass through a branded template.
 *
 * Languages: en, nl, fr, de, with English as the fallback. Luxembourgish
 * (lb) readers get the English mail: the package has no Luxembourgish
 * footer wording yet, and a mixed-language mail reads worse than a whole one.
 */
export const RESUMATCH_EMAIL_LOCALES = ["en", "nl", "fr", "de"] as const;

export const RESUMATCH_EMAIL_CATALOG = defineEmailCatalog<"welcome", never>({
  locales: [...RESUMATCH_EMAIL_LOCALES],
  fallbackLocale: "en",
  variables: {},
  system: {
    welcome: {
      group: "account",
      name: "Welcome",
      when: "Once, when a person opens ResuMatch for the first time and their workspace is created.",
      variables: ["name"],
      tone: "success",
      canSwitchOff: true,
      reason: "account",
      texts: {
        en: {
          subject: "Welcome to ResuMatch",
          preheader: "Your workspace is ready.",
          heading: "Welcome to ResuMatch",
          body:
            "Hi {{name}},\n\n" +
            "Your ResuMatch workspace is ready. Add your CV once, then paste the link of a job: you get a CV and a cover letter tailored to that job.\n\n" +
            "- Upload your CV or fill in your profile\n" +
            "- Paste the link of a job you want\n" +
            "- Review, adjust and download\n\n" +
            "You stay in control: nothing goes to an employer unless you send it.",
          buttonText: "Open ResuMatch",
          buttonUrl: "/",
        },
        nl: {
          subject: "Welkom bij ResuMatch",
          preheader: "Je werkruimte staat klaar.",
          heading: "Welkom bij ResuMatch",
          body:
            "Dag {{name}},\n\n" +
            "Je ResuMatch-werkruimte staat klaar. Voeg één keer je cv toe en plak daarna de link van een vacature: je krijgt een cv en een sollicitatiebrief op maat van die functie.\n\n" +
            "- Upload je cv of vul je profiel in\n" +
            "- Plak de link van een vacature die je wilt\n" +
            "- Bekijk, pas aan en download\n\n" +
            "Jij houdt de controle: er gaat niets naar een werkgever tenzij jij het verstuurt.",
          buttonText: "ResuMatch openen",
          buttonUrl: "/",
        },
        fr: {
          subject: "Bienvenue sur ResuMatch",
          preheader: "Votre espace est prêt.",
          heading: "Bienvenue sur ResuMatch",
          body:
            "Bonjour {{name}},\n\n" +
            "Votre espace ResuMatch est prêt. Ajoutez votre CV une fois, puis collez le lien d’une offre d’emploi : vous obtenez un CV et une lettre de motivation adaptés à ce poste.\n\n" +
            "- Importez votre CV ou remplissez votre profil\n" +
            "- Collez le lien d’une offre qui vous intéresse\n" +
            "- Relisez, ajustez et téléchargez\n\n" +
            "Vous gardez la main : rien n’est envoyé à un employeur sans que vous l’envoyiez.",
          buttonText: "Ouvrir ResuMatch",
          buttonUrl: "/",
        },
        de: {
          subject: "Willkommen bei ResuMatch",
          preheader: "Ihr Arbeitsbereich ist bereit.",
          heading: "Willkommen bei ResuMatch",
          body:
            "Hallo {{name}},\n\n" +
            "Ihr ResuMatch-Arbeitsbereich ist bereit. Fügen Sie Ihren Lebenslauf einmal hinzu und dann den Link einer Stellenanzeige ein: Sie erhalten einen Lebenslauf und ein Anschreiben, die auf diese Stelle zugeschnitten sind.\n\n" +
            "- Lebenslauf hochladen oder Profil ausfüllen\n" +
            "- Link einer Stelle einfügen, die Sie interessiert\n" +
            "- Prüfen, anpassen und herunterladen\n\n" +
            "Sie behalten die Kontrolle: Nichts geht an einen Arbeitgeber, ohne dass Sie es senden.",
          buttonText: "ResuMatch öffnen",
          buttonUrl: "/",
        },
      },
    },
  },
});

export type ResumatchSystemEmail = (typeof RESUMATCH_EMAIL_CATALOG.systemKeys)[number];

/** The language a mail goes out in: the reader's ResuMatch language when the catalogue has it, else English. */
export function emailLocaleFor(locale: string | null | undefined): string {
  const base = (locale ?? "").toLowerCase().split(/[-_]/)[0] ?? "";
  return (RESUMATCH_EMAIL_LOCALES as readonly string[]).includes(base) ? base : RESUMATCH_EMAIL_CATALOG.fallbackLocale;
}
