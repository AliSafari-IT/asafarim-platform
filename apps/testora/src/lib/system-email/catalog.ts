import { defineEmailCatalog } from "@asafarim/email-templates";

/**
 * Testora's automatic e-mails, from the shared @asafarim/email-templates
 * package. Admins edit their words, or switch them off, at /settings/emails;
 * the starter words below are sent until someone saves a template.
 *
 * Not here: app-auth's sign-in code e-mails, which @asafarim/app-auth sends
 * with its own wording.
 *
 * English only: Testora's interface is English. Addresses come from
 * Testora's own accounts (lib/system-email/recipients.ts); nothing here
 * stores one.
 */
export const TESTORA_EMAIL_CATALOG = defineEmailCatalog<
  "welcome" | "access_request_decided" | "run_finished",
  "role" | "decision" | "run_label" | "run_outcome" | "passed" | "failed" | "total" | "run_url"
>({
  locales: ["en"],
  fallbackLocale: "en",
  variables: {
    role: { description: "The role asked for: Tester, Admin or Superadmin.", sample: "Tester" },
    decision: { description: "approved or declined.", sample: "approved" },
    run_label: { description: "The run's label, or its app when it has none.", sample: "Checkout smoke tests" },
    run_outcome: { description: "passed, failed or could not finish.", sample: "failed" },
    passed: { description: "Cases that passed.", sample: "11" },
    failed: { description: "Cases that failed or errored.", sample: "1" },
    total: { description: "Cases run.", sample: "12" },
    run_url: { description: "Link to the results.", link: true, sample: "https://testora.cloud/results" },
  },
  system: {
    welcome: {
      group: "account",
      name: "Welcome",
      when: "Once, on the first visit after a person creates their Testora account.",
      variables: ["name"],
      tone: "success",
      texts: {
        en: {
          subject: "Welcome to Testora",
          preheader: "Your account is ready.",
          heading: "Welcome to Testora",
          body:
            "Hi {{name}},\n\n" +
            "Your Testora account is ready. You can look around every app, suite and result straight away.\n\n" +
            "- To run tests or report a bug, ask for the Tester role on the Access page\n" +
            "- An admin decides, and you get an e-mail either way\n\n" +
            "> Testora only tests the apps and environments its admins have set up.",
          buttonText: "Open Testora",
          buttonUrl: "/dashboard",
        },
      },
    },
    access_request_decided: {
      group: "access",
      name: "Role request decided",
      when: "When an admin approves or declines a person's request for a role.",
      variables: ["name", "role", "decision"],
      required: ["role", "decision"],
      tone: "info",
      texts: {
        en: {
          subject: "Your {{role}} request was {{decision}}",
          preheader: "An admin decided on your Testora role request.",
          heading: "Your request was {{decision}}",
          body:
            "Hi {{name}},\n\n" +
            "An admin has **{{decision}}** your request for the **{{role}}** role in Testora.\n\n" +
            "If it was approved, the role is yours now: sign in again if Testora doesn't show it yet. " +
            "If it was declined, you can ask again in a day.",
          buttonText: "Open Access",
          buttonUrl: "/settings/access",
        },
      },
    },
    run_finished: {
      group: "runs",
      name: "Test run finished",
      when: "When a test run someone started ends (not when they cancel it).",
      variables: ["name", "run_label", "run_outcome", "passed", "failed", "total", "run_url"],
      required: ["run_outcome"],
      tone: "info",
      texts: {
        en: {
          subject: "Test run {{run_outcome}}: {{run_label}}",
          preheader: "{{passed}} of {{total}} cases passed.",
          heading: "Your test run {{run_outcome}}",
          body:
            "Hi {{name}},\n\n" +
            "**{{run_label}}** has ended: it {{run_outcome}}.\n\n" +
            "- Passed: {{passed}}\n" +
            "- Failed or errored: {{failed}}\n" +
            "- Cases run: {{total}}",
          buttonText: "See the results",
          buttonUrl: "{{run_url}}",
        },
      },
    },
  },
});

export type TestoraSystemEmail = (typeof TESTORA_EMAIL_CATALOG.systemKeys)[number];
