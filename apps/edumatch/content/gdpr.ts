/**
 * What EduMatch does with personal data. The privacy notice (/privacy), the cookie policy (/cookies) and the cookie
 * banner are all made from this file by @asafarim/gdpr-be, so keep it equal to what the code really does.
 *
 * Raise `version` when a purpose or a kind of cookie changes: visitors are then asked again.
 *
 * This repository is public: describe security measures here in general terms only.
 */
import { parseConfig, type Language } from "@asafarim/gdpr-be";
import { toBaseLanguage } from "@asafarim/shared-i18n";
import { CONTACT_EMAIL } from "@/lib/contact";

const HOSTING = {
  en: "Our hosting provider",
  nl: "Onze hostingprovider",
  fr: "Notre hébergeur",
  de: "Unser Hosting-Anbieter",
};
const FILE_STORAGE = {
  en: "DigitalOcean, which stores the files",
  nl: "DigitalOcean, dat de bestanden bewaart",
  fr: "DigitalOcean, qui stocke les fichiers",
  de: "DigitalOcean, das die Dateien speichert",
};
const EMAIL_PROVIDER = {
  en: "Resend, which sends our e-mails",
  nl: "Resend, dat onze e-mails verstuurt",
  fr: "Resend, qui envoie nos e-mails",
  de: "Resend, das unsere E-Mails versendet",
};
const ADMINS = {
  en: "EduMatch administrators",
  nl: "Beheerders van EduMatch",
  fr: "Les administrateurs d’EduMatch",
  de: "EduMatch-Administratoren",
};
const STUDENTS = { en: "Students", nl: "Leerlingen en studenten", fr: "Les élèves et étudiants", de: "Schüler und Studierende" };
const TUTORS = { en: "Tutors", nl: "Tutors", fr: "Les tuteurs", de: "Tutoren" };
const UNITED_STATES = { en: "the United States", nl: "de Verenigde Staten", fr: "États-Unis", de: "Vereinigte Staaten" };
const toUnitedStates = (...recipients: string[]) =>
  recipients.map((recipient) => ({
    recipient,
    country: UNITED_STATES,
    safeguard: "standard_contractual_clauses",
  }));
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
const WITH_ACCOUNT = withBackups({
  en: "As long as you have an account, or until you ask us to delete it earlier.",
  nl: "Zolang u een account hebt, of tot u ons vraagt het eerder te verwijderen.",
  fr: "Tant que vous avez un compte, ou jusqu’à ce que vous en demandiez la suppression plus tôt.",
  de: "Solange Sie ein Konto haben, oder bis Sie uns bitten, die Daten früher zu löschen.",
});
const ONE_YEAR = { en: "1 year", nl: "1 jaar", fr: "1 an", de: "1 Jahr" };

export const gdpr = parseConfig({
  version: "2026-12-26",
  updated: "2026-12-26",
  controller: {
    name: "ASafariM Digital",
    address: "Hasselt, Belgium",
    email: CONTACT_EMAIL,
  },
  site: {
    name: "EduMatch",
    url: "https://edumatch.asafarim.com",
    privacyUrl: "/privacy",
    cookiesUrl: "/cookies",
  },
  languages: ["en", "nl", "fr", "de"],
  offeredToChildren: true,
  processing: [
    {
      id: "account",
      name: {
        en: "Your account and profile",
        nl: "Uw account en profiel",
        fr: "Votre compte et votre profil",
        de: "Ihr Konto und Profil",
      },
      purpose: {
        en: "To sign you in with your ASafariM account and set up EduMatch for you. An administrator approves each account before it can be used. The privacy notice of asafarim.com explains the account itself.",
        nl: "Om u aan te melden met uw ASafariM-account en EduMatch voor u in te stellen. Een beheerder keurt elk account goed voordat het kan worden gebruikt. De privacyverklaring van asafarim.com legt het account zelf uit.",
        fr: "Pour vous connecter avec votre compte ASafariM et configurer EduMatch pour vous. Un administrateur approuve chaque compte avant son utilisation. La déclaration de confidentialité d’asafarim.com explique le compte lui-même.",
        de: "Um Sie mit Ihrem ASafariM-Konto anzumelden und EduMatch für Sie einzurichten. Ein Administrator gibt jedes Konto frei, bevor es genutzt werden kann. Die Datenschutzerklärung von asafarim.com erklärt das Konto selbst.",
      },
      people: {
        en: "Students, parents, guardians and tutors",
        nl: "Leerlingen, studenten, ouders, voogden en tutors",
        fr: "Les élèves, étudiants, parents, tuteurs légaux et enseignants",
        de: "Schüler, Studierende, Eltern, Vormunde und Tutoren",
      },
      data: [
        {
          en: "Name, e-mail address, role and picture. Students under 13 can only use a drawn picture",
          nl: "Naam, e-mailadres, rol en foto. Leerlingen jonger dan 13 kunnen alleen een getekend plaatje gebruiken",
          fr: "Nom, adresse e-mail, rôle et photo. Les élèves de moins de 13 ans ne peuvent utiliser qu’une image dessinée",
          de: "Name, E-Mail-Adresse, Rolle und Bild. Schüler unter 13 Jahren können nur ein gezeichnetes Bild verwenden",
        },
        {
          en: "For students: date of birth, country, level, subjects, preferred language and, if you give it, your address and location",
          nl: "Voor leerlingen en studenten: geboortedatum, land, niveau, vakken, voorkeurstaal en, als u die geeft, uw adres en locatie",
          fr: "Pour les élèves : date de naissance, pays, niveau, matières, langue préférée et, si vous les donnez, votre adresse et votre position",
          de: "Bei Schülern: Geburtsdatum, Land, Niveau, Fächer, bevorzugte Sprache und, wenn Sie sie angeben, Ihre Adresse und Ihr Standort",
        },
        {
          en: "Your notifications and notification settings",
          nl: "Uw meldingen en meldingsinstellingen",
          fr: "Vos notifications et vos réglages de notification",
          de: "Ihre Benachrichtigungen und deren Einstellungen",
        },
      ],
      legalBasis: "contract",
      recipients: [ADMINS, HOSTING, FILE_STORAGE, EMAIL_PROVIDER],
      transfers: toUnitedStates("DigitalOcean", "Resend"),
      retention: WITH_ACCOUNT,
      required: {
        en: "You need an account to use EduMatch. Students must give their date of birth, so that we know whether a parent or guardian has to manage the profile. An address is optional.",
        nl: "U hebt een account nodig om EduMatch te gebruiken. Leerlingen moeten hun geboortedatum geven, zodat we weten of een ouder of voogd het profiel moet beheren. Een adres is niet verplicht.",
        fr: "Il faut un compte pour utiliser EduMatch. Les élèves doivent indiquer leur date de naissance, pour que nous sachions si un parent ou tuteur légal doit gérer le profil. L’adresse est facultative.",
        de: "Für EduMatch brauchen Sie ein Konto. Schüler müssen ihr Geburtsdatum angeben, damit wir wissen, ob ein Elternteil oder Vormund das Profil verwalten muss. Eine Adresse ist freiwillig.",
      },
      security: "Encrypted connections, role-based access, private file storage",
    },
    {
      id: "minors",
      name: {
        en: "Children and their parents or guardians",
        nl: "Kinderen en hun ouders of voogden",
        fr: "Les enfants et leurs parents ou tuteurs légaux",
        de: "Kinder und ihre Eltern oder Vormunde",
      },
      purpose: {
        en: "To let a parent or guardian create and manage the profile of a child who is too young to do so, and to have them make the bookings. Requests from anyone under 18, or whose age we don't know, go only to tutors we have cleared for working with minors. The age for managing your own profile is 13 in Belgium, 15 in France and 16 in the Netherlands, Luxembourg, Germany and every other country.",
        nl: "Om een ouder of voogd het profiel te laten maken en beheren van een kind dat daar te jong voor is, en hen de boekingen te laten doen. Aanvragen van iedereen onder 18, of van wie we de leeftijd niet kennen, gaan alleen naar tutors die we voor werk met minderjarigen hebben goedgekeurd. De leeftijd om zelf een profiel te beheren is 13 in België, 15 in Frankrijk en 16 in Nederland, Luxemburg, Duitsland en elk ander land.",
        fr: "Pour permettre à un parent ou tuteur légal de créer et gérer le profil d’un enfant trop jeune pour le faire, et pour qu’il fasse les réservations. Les demandes de toute personne de moins de 18 ans, ou dont nous ne connaissons pas l’âge, ne vont qu’aux enseignants que nous avons approuvés pour travailler avec des mineurs. L’âge pour gérer soi-même son profil est de 13 ans en Belgique, 15 ans en France et 16 ans aux Pays-Bas, au Luxembourg, en Allemagne et dans tout autre pays.",
        de: "Damit ein Elternteil oder Vormund das Profil eines Kindes anlegen und verwalten kann, das dafür zu jung ist, und damit diese Person die Buchungen vornimmt. Anfragen von Personen unter 18 Jahren oder mit unbekanntem Alter gehen nur an Tutoren, die wir für die Arbeit mit Minderjährigen zugelassen haben. Die Altersgrenze für ein selbst verwaltetes Profil ist 13 Jahre in Belgien, 15 in Frankreich und 16 in den Niederlanden, Luxemburg, Deutschland und jedem anderen Land.",
      },
      people: {
        en: "Children whose profile is managed for them, and the parents or guardians who do so",
        nl: "Kinderen van wie het profiel wordt beheerd, en de ouders of voogden die dat doen",
        fr: "Les enfants dont le profil est géré pour eux, et les parents ou tuteurs légaux qui le gèrent",
        de: "Kinder, deren Profil für sie verwaltet wird, und die Eltern oder Vormunde, die das tun",
      },
      data: [
        {
          en: "The child’s name, date of birth, level and subjects",
          nl: "De naam, geboortedatum, het niveau en de vakken van het kind",
          fr: "Le nom, la date de naissance, le niveau et les matières de l’enfant",
          de: "Name, Geburtsdatum, Niveau und Fächer des Kindes",
        },
        {
          en: "The name and e-mail address of the parent or guardian, and which children they manage",
          nl: "De naam en het e-mailadres van de ouder of voogd, en welke kinderen die beheert",
          fr: "Le nom et l’adresse e-mail du parent ou tuteur légal, et les enfants dont il gère le profil",
          de: "Name und E-Mail-Adresse des Elternteils oder Vormunds und welche Kinder diese Person verwaltet",
        },
      ],
      legalBasis: "legitimate_interests",
      interest: {
        en: "Protecting children, and knowing who may decide for them",
        nl: "Kinderen beschermen, en weten wie voor hen mag beslissen",
        fr: "Protéger les enfants et savoir qui peut décider pour eux",
        de: "Kinder zu schützen und zu wissen, wer für sie entscheiden darf",
      },
      recipients: [ADMINS, HOSTING],
      retention: withBackups({
        en: "As long as the child’s profile exists. A parent or guardian can ask us to delete it at any time.",
        nl: "Zolang het profiel van het kind bestaat. Een ouder of voogd kan ons op elk moment vragen het te verwijderen.",
        fr: "Tant que le profil de l’enfant existe. Un parent ou tuteur légal peut en demander la suppression à tout moment.",
        de: "Solange das Profil des Kindes besteht. Ein Elternteil oder Vormund kann uns jederzeit bitten, es zu löschen.",
      }),
      source: {
        en: "The parent or guardian gives us the child’s data. Their own name and e-mail address come from their account.",
        nl: "De ouder of voogd geeft ons de gegevens van het kind. Hun eigen naam en e-mailadres komen uit hun account.",
        fr: "Le parent ou tuteur légal nous donne les données de l’enfant. Son propre nom et son adresse e-mail viennent de son compte.",
        de: "Der Elternteil oder Vormund gibt uns die Daten des Kindes. Name und E-Mail-Adresse dieser Person stammen aus deren Konto.",
      },
      security: "Age checked on the server, role-based access",
    },
    {
      id: "learning-help",
      name: {
        en: "Questions and AI help",
        nl: "Vragen en AI-hulp",
        fr: "Questions et aide par IA",
        de: "Fragen und KI-Hilfe",
      },
      purpose: {
        en: "To explain your question, keep the conversation and write your learning brief: a summary of what you want to learn. A filter also checks each homework question first. It refuses cheating and points you to people who can help when something is wrong. Before your text goes to the AI provider, we remove the e-mail addresses and phone numbers we recognise in it, but not those in photos, recordings and files. Please leave out names, addresses, phone numbers and other private details.",
        nl: "Om uw vraag uit te leggen, het gesprek te bewaren en uw leerfiche te schrijven: een samenvatting van wat u wilt leren. Een filter controleert ook eerst elke huiswerkvraag. Het weigert bedrog en verwijst u naar mensen die kunnen helpen als er iets ergs is. Voordat uw tekst naar de AI-aanbieder gaat, halen we de e-mailadressen en telefoonnummers eruit die we herkennen, maar niet die in foto’s, opnames en bestanden. Laat namen, adressen, telefoonnummers en andere privégegevens weg.",
        fr: "Pour expliquer votre question, conserver la conversation et rédiger votre fiche d’apprentissage : un résumé de ce que vous voulez apprendre. Un filtre vérifie aussi d’abord chaque question de devoirs. Il refuse la triche et vous oriente vers des personnes qui peuvent aider en cas de problème grave. Avant l’envoi de votre texte au fournisseur d’IA, nous en retirons les adresses e-mail et numéros de téléphone que nous reconnaissons, mais pas ceux des photos, enregistrements et fichiers. N’indiquez pas de noms, d’adresses, de numéros de téléphone ni d’autres détails privés.",
        de: "Um Ihre Frage zu erklären, das Gespräch aufzubewahren und Ihre Lernübersicht zu schreiben: eine Zusammenfassung dessen, was Sie lernen möchten. Ein Filter prüft außerdem zuerst jede Hausaufgabenfrage. Er lehnt Betrug ab und verweist Sie an Menschen, die helfen können, wenn etwas nicht stimmt. Bevor Ihr Text an den KI-Anbieter geht, entfernen wir daraus die E-Mail-Adressen und Telefonnummern, die wir erkennen, nicht aber die in Fotos, Aufnahmen und Dateien. Bitte lassen Sie Namen, Adressen, Telefonnummern und andere private Angaben weg.",
      },
      people: STUDENTS,
      data: [
        {
          en: "What you type, the photos, voice recordings and files you add, and the answers",
          nl: "Wat u typt, de foto’s, spraakopnames en bestanden die u toevoegt, en de antwoorden",
          fr: "Ce que vous écrivez, les photos, enregistrements vocaux et fichiers que vous ajoutez, et les réponses",
          de: "Was Sie schreiben, die Fotos, Sprachaufnahmen und Dateien, die Sie hinzufügen, und die Antworten",
        },
        {
          en: "Your learning brief: subject, level, school year, goal, difficulties, language, city, availability and deadline",
          nl: "Uw leerfiche: vak, niveau, schooljaar, doel, moeilijkheden, taal, stad, beschikbaarheid en deadline",
          fr: "Votre fiche d’apprentissage : matière, niveau, année scolaire, objectif, difficultés, langue, ville, disponibilités et échéance",
          de: "Ihre Lernübersicht: Fach, Niveau, Schuljahr, Ziel, Schwierigkeiten, Sprache, Stadt, Verfügbarkeit und Frist",
        },
        {
          en: "How often you use the AI and what that costs us",
          nl: "Hoe vaak u de AI gebruikt en wat dat ons kost",
          fr: "La fréquence à laquelle vous utilisez l’IA et ce que cela nous coûte",
          de: "Wie oft Sie die KI nutzen und was uns das kostet",
        },
      ],
      legalBasis: "contract",
      recipients: [
        {
          en: "OpenAI, or Anthropic when OpenAI does not answer: the AI providers that read your question, photos and recordings",
          nl: "OpenAI, of Anthropic als OpenAI niet antwoordt: de AI-aanbieders die uw vraag, foto’s en opnames lezen",
          fr: "OpenAI, ou Anthropic quand OpenAI ne répond pas : les fournisseurs d’IA qui lisent votre question, vos photos et vos enregistrements",
          de: "OpenAI, oder Anthropic, wenn OpenAI nicht antwortet: die KI-Anbieter, die Ihre Frage, Fotos und Aufnahmen lesen",
        },
        ADMINS,
        HOSTING,
        FILE_STORAGE,
      ],
      transfers: toUnitedStates("OpenAI", "Anthropic", "DigitalOcean"),
      retention: WITH_ACCOUNT,
      security: "Encrypted connections, private file storage, links to files expire",
    },
    {
      id: "learning-support",
      name: {
        en: "Learning support needs",
        nl: "Nood aan extra ondersteuning",
        fr: "Besoins d’accompagnement particulier",
        de: "Besonderer Unterstützungsbedarf",
      },
      purpose: {
        en: "To let a tutor take your needs into account, for example dyslexia. This can say something about your health, so tutors see it only if you say yes to that when you approve your learning brief. Without your yes we remove it from the brief.",
        nl: "Om een tutor rekening te laten houden met uw noden, bijvoorbeeld dyslexie. Dit kan iets over uw gezondheid zeggen, dus tutors zien het alleen als u daar ja op zegt wanneer u uw leerfiche goedkeurt. Zonder uw ja halen we het uit de fiche.",
        fr: "Pour qu’un enseignant puisse tenir compte de vos besoins, par exemple une dyslexie. Cela peut révéler quelque chose sur votre santé : les enseignants ne le voient que si vous l’acceptez en approuvant votre fiche. Sans votre accord, nous le retirons de la fiche.",
        de: "Damit ein Tutor auf Ihre Bedürfnisse eingehen kann, zum Beispiel auf eine Legasthenie. Das kann etwas über Ihre Gesundheit aussagen. Tutoren sehen es nur, wenn Sie dem beim Bestätigen Ihrer Lernübersicht zustimmen. Ohne Ihre Zustimmung entfernen wir es aus der Übersicht.",
      },
      people: STUDENTS,
      data: [
        {
          en: "What you tell us about the support you need",
          nl: "Wat u ons vertelt over de ondersteuning die u nodig hebt",
          fr: "Ce que vous nous dites sur l’accompagnement dont vous avez besoin",
          de: "Was Sie uns über Ihren Unterstützungsbedarf mitteilen",
        },
      ],
      legalBasis: "consent",
      specialCategory: true,
      recipients: [
        {
          en: "The tutors who are invited after you approve your learning brief",
          nl: "De tutors die worden uitgenodigd nadat u uw leerfiche hebt goedgekeurd",
          fr: "Les enseignants invités après que vous avez approuvé votre fiche d’apprentissage",
          de: "Die Tutoren, die eingeladen werden, nachdem Sie Ihre Lernübersicht bestätigt haben",
        },
        {
          en: "The AI providers, because this is part of the conversation",
          nl: "De AI-aanbieders, omdat dit deel is van het gesprek",
          fr: "Les fournisseurs d’IA, car cela fait partie de la conversation",
          de: "Die KI-Anbieter, weil es Teil des Gesprächs ist",
        },
        ADMINS,
        HOSTING,
      ],
      transfers: toUnitedStates("OpenAI", "Anthropic"),
      retention: WITH_ACCOUNT,
      required: {
        en: "No. EduMatch works the same without it.",
        nl: "Nee. EduMatch werkt net zo goed zonder.",
        fr: "Non. EduMatch fonctionne de la même façon sans cette information.",
        de: "Nein. EduMatch funktioniert ohne diese Angabe genauso.",
      },
      security: "Shown only to invited tutors and administrators",
    },
    {
      id: "matching",
      name: {
        en: "Finding a tutor and lessons",
        nl: "Een tutor vinden en lessen",
        fr: "Trouver un enseignant et suivre des cours",
        de: "Tutorensuche und Unterricht",
      },
      purpose: {
        en: "To suggest suitable tutors, arrange lessons and keep a record of your progress. Tutors are ranked by a score for subject, level, language, distance, availability and reviews. You always choose the tutor yourself.",
        nl: "Om geschikte tutors voor te stellen, lessen te regelen en uw vooruitgang bij te houden. Tutors worden gerangschikt met een score voor vak, niveau, taal, afstand, beschikbaarheid en beoordelingen. U kiest de tutor altijd zelf.",
        fr: "Pour proposer des enseignants adaptés, organiser les cours et suivre vos progrès. Les enseignants sont classés selon un score : matière, niveau, langue, distance, disponibilité et avis. C’est toujours vous qui choisissez.",
        de: "Um passende Tutoren vorzuschlagen, Unterricht zu organisieren und Ihren Fortschritt festzuhalten. Tutoren werden nach einer Punktzahl für Fach, Niveau, Sprache, Entfernung, Verfügbarkeit und Bewertungen geordnet. Den Tutor wählen Sie immer selbst.",
      },
      people: { en: "Students and tutors", nl: "Leerlingen, studenten en tutors", fr: "Les élèves, étudiants et enseignants", de: "Schüler, Studierende und Tutoren" },
      data: [
        {
          en: "Requests, quotes, bookings, cancellations and disputes",
          nl: "Aanvragen, offertes, boekingen, annuleringen en geschillen",
          fr: "Demandes, devis, réservations, annulations et litiges",
          de: "Anfragen, Angebote, Buchungen, Stornierungen und Streitfälle",
        },
        {
          en: "Lesson reports: attendance, topics, notes, homework and progress",
          nl: "Lesverslagen: aanwezigheid, onderwerpen, notities, huiswerk en vooruitgang",
          fr: "Comptes rendus de cours : présence, sujets, notes, devoirs et progrès",
          de: "Unterrichtsberichte: Anwesenheit, Themen, Notizen, Hausaufgaben und Fortschritt",
        },
        {
          en: "Reviews of tutors. Other signed-in users see them without your name",
          nl: "Beoordelingen van tutors. Andere aangemelde gebruikers zien ze zonder uw naam",
          fr: "Avis sur les enseignants. Les autres utilisateurs connectés les voient sans votre nom",
          de: "Bewertungen von Tutoren. Andere angemeldete Nutzer sehen sie ohne Ihren Namen",
        },
      ],
      legalBasis: "contract",
      recipients: [
        {
          en: "Tutors: your learning brief or question with its files once you ask for tutors, and the student's name once a quote is accepted",
          nl: "Tutors: uw leerfiche of vraag met de bestanden zodra u om tutors vraagt, en de naam van de leerling zodra een offerte is aanvaard",
          fr: "Les enseignants : votre fiche ou votre question avec ses fichiers dès que vous demandez des enseignants, et le nom de l’élève dès qu’un devis est accepté",
          de: "Tutoren: Ihre Lernübersicht oder Frage mit den Dateien, sobald Sie nach Tutoren fragen, sowie der Name des Schülers, sobald ein Angebot angenommen ist",
        },
        ADMINS,
        HOSTING,
        EMAIL_PROVIDER,
        {
          en: "Google Maps, only when an address has to be turned into a place on the map. It receives the address, not your name",
          nl: "Google Maps, alleen als een adres in een plaats op de kaart moet worden omgezet. Het krijgt het adres, niet uw naam",
          fr: "Google Maps, uniquement quand une adresse doit être convertie en un point sur la carte. Il reçoit l’adresse, pas votre nom",
          de: "Google Maps, nur wenn eine Adresse in einen Ort auf der Karte umgewandelt werden muss. Es erhält die Adresse, nicht Ihren Namen",
        },
      ],
      transfers: toUnitedStates("Google", "Resend"),
      retention: WITH_ACCOUNT,
      security: "Role-based access, links to files expire",
    },
    {
      id: "tutors",
      name: {
        en: "Tutor profiles and checks",
        nl: "Tutorprofielen en controles",
        fr: "Profils et vérifications des enseignants",
        de: "Tutorenprofile und Prüfungen",
      },
      purpose: {
        en: "To show signed-in users who the tutors are and to check tutors before they may teach, with an extra check before they may teach minors",
        nl: "Om aangemelde gebruikers te tonen wie de tutors zijn en tutors te controleren voordat ze les mogen geven, met een extra controle voor lessen aan minderjarigen",
        fr: "Pour présenter les enseignants aux utilisateurs connectés et les vérifier avant qu’ils puissent enseigner, avec un contrôle supplémentaire avant d’enseigner à des mineurs",
        de: "Um angemeldeten Nutzern die Tutoren zu zeigen und Tutoren zu prüfen, bevor sie unterrichten dürfen, mit einer zusätzlichen Prüfung vor dem Unterricht mit Minderjährigen",
      },
      people: TUTORS,
      data: [
        {
          en: "Name, picture, description, subjects, qualifications, rate, availability, address, location and reviews",
          nl: "Naam, foto, beschrijving, vakken, kwalificaties, tarief, beschikbaarheid, adres, locatie en beoordelingen",
          fr: "Nom, photo, description, matières, qualifications, tarif, disponibilités, adresse, position et avis",
          de: "Name, Bild, Beschreibung, Fächer, Qualifikationen, Preis, Verfügbarkeit, Adresse, Standort und Bewertungen",
        },
        {
          en: "The documents and messages you send us for the check, and its result",
          nl: "De documenten en berichten die u ons voor de controle stuurt, en het resultaat",
          fr: "Les documents et messages que vous nous envoyez pour la vérification, et son résultat",
          de: "Die Dokumente und Nachrichten, die Sie uns für die Prüfung senden, und deren Ergebnis",
        },
      ],
      legalBasis: "contract",
      recipients: [
        {
          en: "Signed-in users, who see your public profile but not your documents",
          nl: "Aangemelde gebruikers, die uw openbare profiel zien maar niet uw documenten",
          fr: "Les utilisateurs connectés, qui voient votre profil public mais pas vos documents",
          de: "Angemeldete Nutzer, die Ihr öffentliches Profil sehen, aber nicht Ihre Dokumente",
        },
        ADMINS,
        HOSTING,
        FILE_STORAGE,
        {
          en: "Google Maps, which receives your address to find its location",
          nl: "Google Maps, dat uw adres krijgt om de locatie te vinden",
          fr: "Google Maps, qui reçoit votre adresse pour en trouver la position",
          de: "Google Maps, das Ihre Adresse erhält, um den Standort zu finden",
        },
      ],
      transfers: toUnitedStates("DigitalOcean", "Google"),
      retention: WITH_ACCOUNT,
      security: "Private file storage, role-based access",
    },
    {
      id: "payments",
      name: { en: "Payments", nl: "Betalingen", fr: "Paiements", de: "Zahlungen" },
      purpose: {
        en: "To pay for lessons and pay out tutors, when real payments are switched on. EduMatch is a demonstration and can run with test payments only.",
        nl: "Om lessen te betalen en tutors uit te betalen, als echte betalingen aan staan. EduMatch is een demonstratie en kan met alleen testbetalingen draaien.",
        fr: "Pour payer les cours et verser leur part aux enseignants, quand les paiements réels sont activés. EduMatch est une démonstration et peut fonctionner uniquement avec des paiements de test.",
        de: "Um Unterricht zu bezahlen und Tutoren auszuzahlen, wenn echte Zahlungen eingeschaltet sind. EduMatch ist eine Demonstration und kann nur mit Testzahlungen laufen.",
      },
      people: { en: "People who pay, and tutors", nl: "Mensen die betalen, en tutors", fr: "Les personnes qui paient et les enseignants", de: "Zahlende Personen und Tutoren" },
      data: [
        {
          en: "Amounts, dates and payment references. Stripe handles card and bank details, and we never receive them",
          nl: "Bedragen, data en betalingskenmerken. Stripe verwerkt kaart- en bankgegevens, en wij krijgen die nooit",
          fr: "Montants, dates et références de paiement. Stripe traite les données de carte et de banque ; nous ne les recevons jamais",
          de: "Beträge, Daten und Zahlungsreferenzen. Karten- und Bankdaten verarbeitet Stripe, wir erhalten sie nie",
        },
      ],
      legalBasis: "contract",
      recipients: [
        {
          en: "Stripe, the payment provider",
          nl: "Stripe, de betaaldienst",
          fr: "Stripe, le prestataire de paiement",
          de: "Stripe, der Zahlungsdienstleister",
        },
        ADMINS,
        HOSTING,
      ],
      transfers: toUnitedStates("Stripe"),
      retention: withBackups({
        en: "As long as you have an account. For real payments, tax law can require us to keep records longer.",
        nl: "Zolang u een account hebt. Voor echte betalingen kan de belastingwet ons verplichten gegevens langer te bewaren.",
        fr: "Tant que vous avez un compte. Pour les paiements réels, la loi fiscale peut nous obliger à conserver des données plus longtemps.",
        de: "Solange Sie ein Konto haben. Bei echten Zahlungen kann uns das Steuerrecht verpflichten, Daten länger aufzubewahren.",
      }),
      security: "Payment details handled by Stripe",
    },
    {
      id: "audit-log",
      name: { en: "Activity log", nl: "Activiteitenlogboek", fr: "Journal d’activité", de: "Aktivitätsprotokoll" },
      purpose: {
        en: "To find out what happened when there is a dispute, a mistake or abuse",
        nl: "Om na te gaan wat er is gebeurd bij een geschil, een fout of misbruik",
        fr: "Pour comprendre ce qui s’est passé en cas de litige, d’erreur ou d’abus",
        de: "Um bei Streitfällen, Fehlern oder Missbrauch nachzuvollziehen, was geschehen ist",
      },
      people: { en: "Everyone with an account", nl: "Iedereen met een account", fr: "Toute personne ayant un compte", de: "Alle Personen mit einem Konto" },
      data: [
        {
          en: "Who did what and when, for example a booking or the check of a tutor",
          nl: "Wie wat wanneer deed, bijvoorbeeld een boeking of de controle van een tutor",
          fr: "Qui a fait quoi et quand, par exemple une réservation ou la vérification d’un enseignant",
          de: "Wer was wann getan hat, zum Beispiel eine Buchung oder die Prüfung eines Tutors",
        },
      ],
      legalBasis: "legitimate_interests",
      interest: {
        en: "Keeping EduMatch safe and settling disputes fairly",
        nl: "EduMatch veilig houden en geschillen eerlijk oplossen",
        fr: "Assurer la sécurité d’EduMatch et régler les litiges équitablement",
        de: "EduMatch sicher zu halten und Streitfälle fair zu klären",
      },
      recipients: [ADMINS, HOSTING],
      retention: {
        en: "As long as we need it for these purposes. When your account is deleted, the log no longer links to your account.",
        nl: "Zolang we het voor deze doelen nodig hebben. Als uw account wordt verwijderd, verwijst het logboek niet meer naar uw account.",
        fr: "Tant que nous en avons besoin à ces fins. Quand votre compte est supprimé, le journal ne renvoie plus à votre compte.",
        de: "Solange wir es für diese Zwecke brauchen. Wird Ihr Konto gelöscht, verweist das Protokoll nicht mehr auf Ihr Konto.",
      },
      security: "Readable by administrators only",
    },
    {
      id: "statistics",
      name: { en: "Website statistics", nl: "Websitestatistieken", fr: "Statistiques du site", de: "Website-Statistik" },
      purpose: {
        en: "To see how many people visit our public pages, such as the home page and the help pages. We do not count anything on the pages for students, parents, tutors and administrators.",
        nl: "Om te zien hoeveel mensen onze openbare pagina’s bezoeken, zoals de startpagina en de hulppagina’s. Op de pagina’s voor leerlingen, ouders, tutors en beheerders tellen we niets.",
        fr: "Pour voir combien de personnes visitent nos pages publiques, comme l’accueil et l’aide. Nous ne comptons rien sur les pages destinées aux élèves, parents, enseignants et administrateurs.",
        de: "Um zu sehen, wie viele Personen unsere öffentlichen Seiten besuchen, etwa die Startseite und die Hilfe. Auf den Seiten für Schüler, Eltern, Tutoren und Administratoren zählen wir nichts.",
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
      provider: "EduMatch",
    },
    ...(["cookie", "localStorage"] as const).map((storage) => ({
      name: "theme",
      category: "necessary",
      storage,
      purpose: {
        en: "Remembers whether you chose light or dark",
        nl: "Onthoudt of u licht of donker hebt gekozen",
        fr: "Retient votre choix entre clair et sombre",
        de: "Merkt sich, ob Sie hell oder dunkel gewählt haben",
      },
      duration:
        storage === "cookie"
          ? ONE_YEAR
          : {
              en: "Until you clear your browser data",
              nl: "Tot u uw browsergegevens wist",
              fr: "Jusqu’à ce que vous effaciez les données du navigateur",
              de: "Bis Sie Ihre Browserdaten löschen",
            },
      provider: "EduMatch",
    })),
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
      provider: "EduMatch",
    },
    {
      name: "Umami",
      category: "analytics",
      storage: "other",
      purpose: {
        en: "A script that counts visits to our public pages. It sets no cookie.",
        nl: "Een script dat bezoeken aan onze openbare pagina’s telt. Het plaatst geen cookie.",
        fr: "Un script qui compte les visites de nos pages publiques. Il ne place aucun cookie.",
        de: "Ein Skript, das Besuche unserer öffentlichen Seiten zählt. Es setzt kein Cookie.",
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

/** Above the notice: the text is unreviewed, and EduMatch is a demonstration. */
export const legalDisclaimer: Record<Language, string> = {
  en: "EduMatch is a demonstration, not a working marketplace. This is not final legal text: a lawyer still has to review it.",
  nl: "EduMatch is een demonstratie, geen werkende marktplaats. Dit is geen definitieve juridische tekst: een jurist moet die nog nakijken.",
  fr: "EduMatch est une démonstration, pas une place de marché en activité. Ce texte juridique n’est pas définitif : un juriste doit encore le relire.",
  de: "EduMatch ist eine Demonstration, kein aktiver Marktplatz. Dies ist kein endgültiger Rechtstext: Er muss noch juristisch geprüft werden.",
};

/** The notice in plain words for young students (GDPR art. 12(1)). Keep it equal to the notice below it. */
export const shortVersion: Record<Language, { heading: string; points: string[] }> = {
  en: {
    heading: "The short version, for students",
    points: [
      "Are you under 13 in Belgium, under 15 in France, or under 16 anywhere else? Then a parent or guardian has to make your profile.",
      "An AI service reads your questions, photos and recordings to help you. Leave out your name, address, phone number and school.",
      "Tutors see your question or learning brief only after you ask for a tutor.",
      "You never have to tell us about your health or a learning difficulty.",
      "You or your parent can always ask what we know about you, and ask us to correct or delete it: contact@asafarim.com.",
    ],
  },
  nl: {
    heading: "Kort uitgelegd, voor leerlingen",
    points: [
      "Ben je jonger dan 13 in België, jonger dan 15 in Frankrijk, of jonger dan 16 ergens anders? Dan moet een ouder of voogd je profiel maken.",
      "Een AI-dienst leest je vragen, foto’s en opnames om je te helpen. Laat je naam, adres, telefoonnummer en school weg.",
      "Tutors zien je vraag of leerfiche pas nadat je om een tutor vraagt.",
      "Je hoeft ons nooit iets te vertellen over je gezondheid of een leerprobleem.",
      "Jij of je ouder kan altijd vragen wat we over je weten, en vragen om het te verbeteren of te verwijderen: contact@asafarim.com.",
    ],
  },
  fr: {
    heading: "En bref, pour les élèves",
    points: [
      "Tu as moins de 13 ans en Belgique, moins de 15 ans en France ou moins de 16 ans ailleurs ? Alors un parent ou tuteur légal doit créer ton profil.",
      "Un service d’IA lit tes questions, tes photos et tes enregistrements pour t’aider. N’indique pas ton nom, ton adresse, ton numéro de téléphone ni ton école.",
      "Les enseignants ne voient ta question ou ta fiche qu’après que tu as demandé un enseignant.",
      "Tu n’es jamais obligé de nous parler de ta santé ou d’une difficulté d’apprentissage.",
      "Toi ou ton parent pouvez toujours demander ce que nous savons de toi, et nous demander de le corriger ou de le supprimer : contact@asafarim.com.",
    ],
  },
  de: {
    heading: "Kurz erklärt, für Schüler",
    points: [
      "Bist du in Belgien unter 13, in Frankreich unter 15 oder anderswo unter 16? Dann muss ein Elternteil oder Vormund dein Profil anlegen.",
      "Ein KI-Dienst liest deine Fragen, Fotos und Aufnahmen, um dir zu helfen. Lass deinen Namen, deine Adresse, deine Telefonnummer und deine Schule weg.",
      "Tutoren sehen deine Frage oder Lernübersicht erst, nachdem du nach einem Tutor gefragt hast.",
      "Du musst uns nie etwas über deine Gesundheit oder eine Lernschwierigkeit erzählen.",
      "Du oder deine Eltern können jederzeit fragen, was wir über dich wissen, und uns bitten, es zu berichtigen oder zu löschen: contact@asafarim.com.",
    ],
  },
};
