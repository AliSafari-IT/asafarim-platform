/**
 * What asafarim.com does with personal data. The privacy notice (/privacy), the cookie policy (/cookies) and the cookie
 * banner are all made from this file by @asafarim/gdpr-be, so keep it equal to what the code really does.
 *
 * Raise `version` when a purpose or a kind of cookie changes: visitors are then asked again.
 *
 * This repository is public: describe security measures here in general terms only.
 */
import { parseConfig, type Language } from "@asafarim/gdpr-be";
import { toBaseLanguage } from "@asafarim/shared-i18n";

const HOSTING = {
  en: "Our hosting provider",
  nl: "Onze hostingprovider",
  fr: "Notre hébergeur",
  de: "Unser Hosting-Anbieter",
};
const EMAIL_PROVIDER = {
  en: "Our e-mail provider",
  nl: "Onze e-mailprovider",
  fr: "Notre fournisseur de messagerie",
  de: "Unser E-Mail-Anbieter",
};
/** Deleted data stays in the nightly backups for 14 days. A copy kept elsewhere can be cleaned up a little later. */
const BACKUPS: Record<Language, string> = {
  en: "After deletion, copies can stay in our backups for 14 days, and sometimes a little longer.",
  nl: "Na verwijdering kunnen kopieën nog 14 dagen in onze back-ups blijven, en soms iets langer.",
  fr: "Après la suppression, des copies peuvent rester 14 jours dans nos sauvegardes, parfois un peu plus longtemps.",
  de: "Nach der Löschung können Kopien noch 14 Tage in unseren Sicherungen bleiben, manchmal etwas länger.",
};
const withBackups = (text: Record<Language, string>): Record<Language, string> => ({
  en: `${text.en} ${BACKUPS.en}`,
  nl: `${text.nl} ${BACKUPS.nl}`,
  fr: `${text.fr} ${BACKUPS.fr}`,
  de: `${text.de} ${BACKUPS.de}`,
});
const VISITORS = { en: "Visitors", nl: "Bezoekers", fr: "Les visiteurs", de: "Besucher" };
const ACCOUNT_HOLDERS = {
  en: "People with an account",
  nl: "Mensen met een account",
  fr: "Les titulaires d’un compte",
  de: "Personen mit einem Konto",
};
const ONE_YEAR = { en: "1 year", nl: "1 jaar", fr: "1 an", de: "1 Jahr" };

export const gdpr = parseConfig({
  version: "2026-12-25",
  updated: "2026-12-26",
  controller: {
    name: "ASafariM Digital",
    address: "Hasselt, Belgium",
    email: "contact@asafarim.com",
  },
  site: {
    name: "asafarim.com",
    url: "https://asafarim.com",
    privacyUrl: "/privacy",
    cookiesUrl: "/cookies",
  },
  languages: ["en", "nl", "fr", "de"],
  processing: [
    {
      id: "accounts",
      name: { en: "Your account", nl: "Uw account", fr: "Votre compte", de: "Ihr Konto" },
      purpose: {
        en: "To create your account on the Hub, sign you in and decide what you may open. You can read the public website without an account.",
        nl: "Om uw account op de Hub te maken, u aan te melden en te bepalen wat u mag openen. De openbare website kunt u zonder account lezen.",
        fr: "Pour créer votre compte sur le Hub, vous connecter et déterminer ce que vous pouvez ouvrir. Le site public se consulte sans compte.",
        de: "Um Ihr Konto im Hub anzulegen, Sie anzumelden und festzulegen, was Sie öffnen dürfen. Die öffentliche Website können Sie ohne Konto lesen.",
      },
      people: ACCOUNT_HOLDERS,
      data: [
        {
          en: "Name, e-mail address and the optional profile fields you fill in",
          nl: "Naam, e-mailadres en de optionele profielvelden die u invult",
          fr: "Nom, adresse e-mail et les champs facultatifs du profil que vous remplissez",
          de: "Name, E-Mail-Adresse und die freiwilligen Profilfelder, die Sie ausfüllen",
        },
        {
          en: "Your password as a one-way hash, your session and your roles",
          nl: "Uw wachtwoord als eenrichtingshash, uw sessie en uw rollen",
          fr: "Votre mot de passe sous forme de hachage irréversible, votre session et vos rôles",
          de: "Ihr Passwort als Einweg-Hash, Ihre Sitzung und Ihre Rollen",
        },
      ],
      legalBasis: "contract",
      recipients: [HOSTING, EMAIL_PROVIDER],
      retention: withBackups({
        en: "Until you ask us to delete your account.",
        nl: "Tot u ons vraagt uw account te verwijderen.",
        fr: "Jusqu’à ce que vous nous demandiez de supprimer votre compte.",
        de: "Bis Sie uns bitten, Ihr Konto zu löschen.",
      }),
      required: {
        en: "Only if you want an account. We then need your e-mail address.",
        nl: "Alleen als u een account wilt. Dan hebben we uw e-mailadres nodig.",
        fr: "Uniquement si vous voulez un compte. Nous avons alors besoin de votre adresse e-mail.",
        de: "Nur wenn Sie ein Konto möchten. Dann brauchen wir Ihre E-Mail-Adresse.",
      },
      security: "Encrypted connections, hashed passwords, role-based access",
    },
    {
      id: "sign-in-history",
      name: {
        en: "Sign-in history",
        nl: "Aanmeldgeschiedenis",
        fr: "Historique des connexions",
        de: "Anmeldeverlauf",
      },
      purpose: {
        en: "To show you your own sign-ins and to find and stop abuse of accounts",
        nl: "Om u uw eigen aanmeldingen te tonen en misbruik van accounts te vinden en te stoppen",
        fr: "Pour vous montrer vos propres connexions et pour détecter et arrêter l’abus de comptes",
        de: "Um Ihnen Ihre eigenen Anmeldungen zu zeigen und den Missbrauch von Konten zu erkennen und zu stoppen",
      },
      people: ACCOUNT_HOLDERS,
      data: [
        {
          en: "Time and way of signing in, IP address, browser and device type",
          nl: "Tijdstip en manier van aanmelden, IP-adres, browser en soort toestel",
          fr: "Heure et mode de connexion, adresse IP, navigateur et type d’appareil",
          de: "Zeitpunkt und Art der Anmeldung, IP-Adresse, Browser und Geräteart",
        },
      ],
      legalBasis: "legitimate_interests",
      interest: {
        en: "Keeping accounts and the platform secure",
        nl: "Accounts en het platform veilig houden",
        fr: "Assurer la sécurité des comptes et de la plateforme",
        de: "Konten und die Plattform sicher halten",
      },
      recipients: [HOSTING],
      retention: withBackups({
        en: "As long as you have an account.",
        nl: "Zolang u een account hebt.",
        fr: "Tant que vous avez un compte.",
        de: "Solange Sie ein Konto haben.",
      }),
      security: "Readable by the account holder and administrators only",
    },
    {
      id: "contact",
      name: { en: "Contact messages", nl: "Contactberichten", fr: "Messages de contact", de: "Kontaktnachrichten" },
      purpose: {
        en: "To answer you. If you are signed in, we also keep a copy in your inbox on the contact page.",
        nl: "Om u te antwoorden. Als u aangemeld bent, bewaren we ook een kopie in uw inbox op de contactpagina.",
        fr: "Pour vous répondre. Si vous êtes connecté, nous conservons aussi une copie dans votre boîte sur la page de contact.",
        de: "Um Ihnen zu antworten. Wenn Sie angemeldet sind, bewahren wir auch eine Kopie in Ihrem Postfach auf der Kontaktseite auf.",
      },
      people: {
        en: "People who write to us",
        nl: "Mensen die ons schrijven",
        fr: "Les personnes qui nous écrivent",
        de: "Personen, die uns schreiben",
      },
      data: [
        {
          en: "Name, e-mail address, your message and any files you attach",
          nl: "Naam, e-mailadres, uw bericht en de bestanden die u toevoegt",
          fr: "Nom, adresse e-mail, votre message et les fichiers que vous joignez",
          de: "Name, E-Mail-Adresse, Ihre Nachricht und angehängte Dateien",
        },
      ],
      legalBasis: "legitimate_interests",
      interest: {
        en: "Answering the people who contact us",
        nl: "Antwoorden aan wie contact met ons opneemt",
        fr: "Répondre aux personnes qui nous contactent",
        de: "Personen zu antworten, die uns kontaktieren",
      },
      recipients: [HOSTING, EMAIL_PROVIDER],
      retention: withBackups({
        en: "As long as we need to handle the conversation. You can delete the copy in your inbox yourself.",
        nl: "Zolang als nodig is om het gesprek af te handelen. De kopie in uw inbox kunt u zelf verwijderen.",
        fr: "Le temps nécessaire au traitement de l’échange. Vous pouvez supprimer vous-même la copie dans votre boîte.",
        de: "So lange, wie wir für das Gespräch brauchen. Die Kopie in Ihrem Postfach können Sie selbst löschen.",
      }),
      security: "Attachments are checked and stored privately",
    },
    {
      id: "ai-tools",
      name: { en: "AI Workbench tools", nl: "AI Workbench-tools", fr: "Outils AI Workbench", de: "AI-Workbench-Werkzeuge" },
      purpose: {
        en: "To produce the result you ask for. When live generation is off for a tool, only prepared examples run and no provider receives anything. Please do not paste passwords, secrets or sensitive personal information.",
        nl: "Om het resultaat te maken dat u vraagt. Als live genereren voor een tool uit staat, draaien alleen voorbereide voorbeelden en ontvangt geen enkele aanbieder iets. Plak geen wachtwoorden, geheimen of gevoelige persoonsgegevens.",
        fr: "Pour produire le résultat que vous demandez. Quand la génération en direct d’un outil est désactivée, seuls des exemples préparés s’exécutent et aucun fournisseur ne reçoit quoi que ce soit. Ne collez pas de mots de passe, de secrets ou de données personnelles sensibles.",
        de: "Um das gewünschte Ergebnis zu erstellen. Ist die Live-Erzeugung eines Werkzeugs ausgeschaltet, laufen nur vorbereitete Beispiele und kein Anbieter erhält etwas. Bitte fügen Sie keine Passwörter, Geheimnisse oder sensiblen personenbezogenen Daten ein.",
      },
      people: VISITORS,
      data: [
        {
          en: "The text you paste, and the result",
          nl: "De tekst die u plakt, en het resultaat",
          fr: "Le texte que vous collez et le résultat",
          de: "Der Text, den Sie einfügen, und das Ergebnis",
        },
      ],
      legalBasis: "contract",
      recipients: [
        HOSTING,
        {
          en: "Anthropic, the AI provider, when live generation is on",
          nl: "Anthropic, de AI-aanbieder, als live genereren aan staat",
          fr: "Anthropic, le fournisseur d’IA, quand la génération en direct est activée",
          de: "Anthropic, der KI-Anbieter, wenn die Live-Erzeugung eingeschaltet ist",
        },
      ],
      transfers: [
        {
          recipient: "Anthropic",
          country: { en: "the United States", nl: "de Verenigde Staten", fr: "États-Unis", de: "Vereinigte Staaten" },
          safeguard: "standard_contractual_clauses",
        },
      ],
      retention: {
        en: "We do not store your text in a database or in logs. The result stays in server memory during the run and for up to two minutes after it, so that a dropped connection can fetch it again. We keep a record of each live run without your text: which tool, the outcome, the time taken, the size and the estimated cost.",
        nl: "We bewaren uw tekst niet in een database of in logboeken. Het resultaat blijft tijdens de uitvoering en tot twee minuten erna in het servergeheugen, zodat een verbroken verbinding het opnieuw kan ophalen. Van elke live uitvoering houden we een registratie bij zonder uw tekst: welke tool, de afloop, de duur, de omvang en de geschatte kosten.",
        fr: "Nous n’enregistrons votre texte ni dans une base de données ni dans des journaux. Le résultat reste dans la mémoire du serveur pendant l’exécution et jusqu’à deux minutes après, pour qu’une connexion interrompue puisse le récupérer. Nous gardons une trace de chaque exécution en direct sans votre texte : l’outil, l’issue, la durée, la taille et le coût estimé.",
        de: "Wir speichern Ihren Text weder in einer Datenbank noch in Protokollen. Das Ergebnis bleibt während des Laufs und bis zu zwei Minuten danach im Arbeitsspeicher des Servers, damit eine unterbrochene Verbindung es erneut abrufen kann. Über jeden Live-Lauf führen wir einen Eintrag ohne Ihren Text: Werkzeug, Ergebnis, Dauer, Umfang und geschätzte Kosten.",
      },
      security: "Encrypted connections, text kept out of databases and logs",
    },
    {
      id: "abuse-limits",
      name: { en: "Limits against abuse", nl: "Limieten tegen misbruik", fr: "Limites contre les abus", de: "Grenzen gegen Missbrauch" },
      purpose: {
        en: "To limit how often one visitor can use the AI tools and the contact form",
        nl: "Om te beperken hoe vaak één bezoeker de AI-tools en het contactformulier kan gebruiken",
        fr: "Pour limiter la fréquence à laquelle un visiteur peut utiliser les outils d’IA et le formulaire de contact",
        de: "Um zu begrenzen, wie oft ein Besucher die KI-Werkzeuge und das Kontaktformular nutzen kann",
      },
      people: VISITORS,
      data: [
        {
          en: "Your IP address, turned into a salted one-way hash",
          nl: "Uw IP-adres, omgezet in een gezouten eenrichtingshash",
          fr: "Votre adresse IP, transformée en un hachage irréversible salé",
          de: "Ihre IP-Adresse, umgewandelt in einen gesalzenen Einweg-Hash",
        },
      ],
      legalBasis: "legitimate_interests",
      interest: {
        en: "Keeping the site available and its costs under control",
        nl: "De site beschikbaar en de kosten beheersbaar houden",
        fr: "Garder le site disponible et ses coûts maîtrisés",
        de: "Die Website verfügbar und die Kosten im Griff zu halten",
      },
      recipients: [HOSTING],
      retention: {
        en: "For the AI tools at most one hour after your last run, for the contact form until the server restarts or needs the space. Only in server memory, never in a database.",
        nl: "Voor de AI-tools hoogstens een uur na uw laatste uitvoering, voor het contactformulier tot de server herstart of de ruimte nodig heeft. Alleen in het servergeheugen, nooit in een database.",
        fr: "Pour les outils d’IA, au plus une heure après votre dernière exécution ; pour le formulaire de contact, jusqu’à ce que le serveur redémarre ou ait besoin de place. Uniquement dans la mémoire du serveur, jamais dans une base de données.",
        de: "Bei den KI-Werkzeugen höchstens eine Stunde nach Ihrem letzten Lauf, beim Kontaktformular bis der Server neu startet oder den Platz braucht. Nur im Arbeitsspeicher, nie in einer Datenbank.",
      },
      security: "Salted hash, memory only",
    },
    {
      id: "statistics",
      name: { en: "Website statistics", nl: "Websitestatistieken", fr: "Statistiques du site", de: "Website-Statistik" },
      purpose: {
        en: "To see how many people visit, which pages they read and which tools they use",
        nl: "Om te zien hoeveel mensen de site bezoeken, welke pagina’s ze lezen en welke tools ze gebruiken",
        fr: "Pour voir combien de personnes visitent le site, quelles pages elles lisent et quels outils elles utilisent",
        de: "Um zu sehen, wie viele Personen die Website besuchen, welche Seiten sie lesen und welche Werkzeuge sie nutzen",
      },
      people: {
        en: "Visitors who allowed statistics",
        nl: "Bezoekers die statistieken hebben toegestaan",
        fr: "Les visiteurs qui ont autorisé les statistiques",
        de: "Besucher, die die Statistik erlaubt haben",
      },
      data: [
        {
          en: "Page, the website you came from, browser, device type, screen size, language and country",
          nl: "Pagina, de website waar u vandaan komt, browser, soort toestel, schermgrootte, taal en land",
          fr: "Page, site d’où vous venez, navigateur, type d’appareil, taille d’écran, langue et pays",
          de: "Seite, die Website, von der Sie kommen, Browser, Geräteart, Bildschirmgröße, Sprache und Land",
        },
        {
          en: "For the AI tools: the tool, its version and the kind of outcome, never your text or results",
          nl: "Voor de AI-tools: de tool, de versie en het soort resultaat, nooit uw tekst of resultaten",
          fr: "Pour les outils d’IA : l’outil, sa version et le type d’issue, jamais votre texte ni vos résultats",
          de: "Bei den KI-Werkzeugen: das Werkzeug, seine Version und die Art des Ergebnisses, nie Ihr Text oder Ihre Ergebnisse",
        },
      ],
      legalBasis: "consent",
      recipients: [HOSTING],
      retention: {
        en: "As long as we need the statistics to see how the site is used. We run the statistics service (Umami) on our own server and share them with nobody.",
        nl: "Zolang we de statistieken nodig hebben om te zien hoe de site wordt gebruikt. We draaien de statistiekendienst (Umami) op onze eigen server en delen ze met niemand.",
        fr: "Tant que nous avons besoin des statistiques pour voir comment le site est utilisé. Le service de statistiques (Umami) tourne sur notre propre serveur et nous ne les partageons avec personne.",
        de: "Solange wir die Statistik brauchen, um zu sehen, wie die Website genutzt wird. Der Statistikdienst (Umami) läuft auf unserem eigenen Server, und wir teilen die Daten mit niemandem.",
      },
      security: "Own server, access for administrators only",
    },
    {
      id: "old-newsletter",
      name: { en: "Former newsletter", nl: "Vroegere nieuwsbrief", fr: "Ancienne newsletter", de: "Früherer Newsletter" },
      purpose: {
        en: "None any more: the newsletter is closed and we send nothing to these addresses. We deleted them in December 2026. They remain only in one backup from before the deletion.",
        nl: "Geen meer: de nieuwsbrief is gestopt en we sturen niets naar deze adressen. We hebben ze in december 2026 verwijderd. Ze staan alleen nog in één back-up van vóór de verwijdering.",
        fr: "Plus aucune : la newsletter est fermée et nous n’envoyons rien à ces adresses. Nous les avons supprimées en décembre 2026. Elles ne figurent plus que dans une sauvegarde antérieure à la suppression.",
        de: "Keiner mehr: Der Newsletter ist eingestellt, und wir senden nichts an diese Adressen. Wir haben sie im Dezember 2026 gelöscht. Sie stehen nur noch in einer Sicherung von vor der Löschung.",
      },
      people: {
        en: "People whose address was entered in the earlier sign-up form",
        nl: "Mensen van wie het adres in het vroegere inschrijfformulier is ingevuld",
        fr: "Les personnes dont l’adresse a été saisie dans l’ancien formulaire d’inscription",
        de: "Personen, deren Adresse im früheren Anmeldeformular eingegeben wurde",
      },
      data: [{ en: "E-mail address", nl: "E-mailadres", fr: "Adresse e-mail", de: "E-Mail-Adresse" }],
      legalBasis: "consent",
      recipients: [HOSTING],
      retention: {
        en: "Until we delete that backup",
        nl: "Tot we die back-up verwijderen",
        fr: "Jusqu’à ce que nous supprimions cette sauvegarde",
        de: "Bis wir diese Sicherung löschen",
      },
      security: "Access for administrators only",
    },
  ],
  cookies: [
    {
      name: "__Secure-authjs.session-token",
      category: "necessary",
      purpose: {
        en: "Keeps you signed in across the platform apps",
        nl: "Houdt u aangemeld in de apps van het platform",
        fr: "Vous garde connecté dans les applications de la plateforme",
        de: "Hält Sie in den Apps der Plattform angemeldet",
      },
      duration: { en: "30 days", nl: "30 dagen", fr: "30 jours", de: "30 Tage" },
      provider: "ASafariM Hub",
    },
    ...["__Secure-authjs.callback-url", "__Host-authjs.csrf-token"].map((name) => ({
      name,
      category: "necessary",
      purpose: {
        en: "Makes signing in safe and brings you back to the page you came from",
        nl: "Maakt aanmelden veilig en brengt u terug naar de pagina waar u vandaan kwam",
        fr: "Sécurise la connexion et vous ramène à la page d’où vous venez",
        de: "Macht die Anmeldung sicher und bringt Sie zur vorherigen Seite zurück",
      },
      duration: {
        en: "Until you close the browser",
        nl: "Tot u de browser sluit",
        fr: "Jusqu’à la fermeture du navigateur",
        de: "Bis Sie den Browser schließen",
      },
      provider: "ASafariM Hub",
    })),
    {
      name: "asafarim-lang",
      category: "necessary",
      purpose: {
        en: "Remembers the language you chose",
        nl: "Onthoudt de taal die u hebt gekozen",
        fr: "Retient la langue que vous avez choisie",
        de: "Merkt sich die von Ihnen gewählte Sprache",
      },
      duration: ONE_YEAR,
      provider: "asafarim.com",
    },
    {
      name: "asafarim-theme",
      category: "necessary",
      storage: "localStorage",
      purpose: {
        en: "Remembers whether you chose light or dark",
        nl: "Onthoudt of u licht of donker hebt gekozen",
        fr: "Retient votre choix entre clair et sombre",
        de: "Merkt sich, ob Sie hell oder dunkel gewählt haben",
      },
      duration: {
        en: "Until you clear your browser data",
        nl: "Tot u uw browsergegevens wist",
        fr: "Jusqu’à ce que vous effaciez les données du navigateur",
        de: "Bis Sie Ihre Browserdaten löschen",
      },
      provider: "asafarim.com",
    },
    {
      name: "gdpr_consent",
      category: "necessary",
      purpose: {
        en: "Remembers your cookie choice",
        nl: "Onthoudt uw cookiekeuze",
        fr: "Retient votre choix concernant les cookies",
        de: "Merkt sich Ihre Cookie-Auswahl",
      },
      duration: { en: "6 months", nl: "6 maanden", fr: "6 mois", de: "6 Monate" },
      provider: "asafarim.com",
    },
    {
      name: "Umami",
      category: "analytics",
      storage: "other",
      purpose: {
        en: "A script that counts page views and the use of our tools. It sets no cookie.",
        nl: "Een script dat paginaweergaven en het gebruik van onze tools telt. Het plaatst geen cookie.",
        fr: "Un script qui compte les pages vues et l’utilisation de nos outils. Il ne place aucun cookie.",
        de: "Ein Skript, das Seitenaufrufe und die Nutzung unserer Werkzeuge zählt. Es setzt kein Cookie.",
      },
      duration: {
        en: "Stores nothing on your device",
        nl: "Bewaart niets op uw toestel",
        fr: "Ne conserve rien sur votre appareil",
        de: "Speichert nichts auf Ihrem Gerät",
      },
      provider: "analytics.asafarim.site",
    },
  ],
});

/** The language of the legal pages for a site locale. Luxembourgish has no legal text, so it gets English. */
export function legalLanguage(locale: string): Language {
  const base = toBaseLanguage(locale);
  return base === "lb" ? "en" : base;
}
