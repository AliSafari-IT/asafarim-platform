import type {
  FunctionalRequirementDefinition,
  TestSuiteDefinition,
  TestFixtureDefinition,
  TestCaseDefinition,
} from "@/test-engine/types";
import { KNOWLEDGE_PROJECT_ID } from "@/data/projects";

/**
 * ASafariM Knowledge (learn.asafarim.site, asafarim-os) — the first app tested the QA way: no Local target, only
 *
 *   - QA (learn.qa.asafarim.site): a copy of production with its own database and its own sign-in
 *     (id.qa.asafarim.site, email codes caught by mail.qa.asafarim.site). Every fixture runs here, including the
 *     ones that create data; the target allows data-changing fixtures.
 *   - Production (learn.asafarim.site): read-only fixtures only. The run route refuses the destructive ones.
 *
 * Fixtures use relative paths, so the target decides the origin. A target's Hub URL is the app's identity issuer
 * (TESTORA_TARGET_HUB_URL), so the sign-in checks follow the right one. See asafarim-os deploy/README.md,
 * "learn.qa.asafarim.site", for the QA stack and its secrets.
 */
export const knowledgeFR: FunctionalRequirementDefinition = {
  id: KNOWLEDGE_PROJECT_ID,
  projectId: KNOWLEDGE_PROJECT_ID,
  title: "Knowledge · Public reading and sign-in",
  description:
    "ASafariM Knowledge: the service is up, the public article list renders, the studio asks for a sign-in, " +
    "and (QA only) a synthetic account signs in with an email code.",
  baseUrl: "https://learn.qa.asafarim.site",
};

export const knowledgeSmokeSuite: TestSuiteDefinition = {
  suiteId: "knowledge-smoke",
  frId: KNOWLEDGE_PROJECT_ID,
  title: "Knowledge · Smoke (read-only)",
  description: "Safe on production: reads pages and the health endpoint, never signs in, never writes.",
};

export const knowledgeSignInSuite: TestSuiteDefinition = {
  suiteId: "knowledge-sign-in",
  frId: KNOWLEDGE_PROJECT_ID,
  title: "Knowledge · Sign-in (QA)",
  description: "A synthetic account signs in through QA's identity with a code read from QA's mail sink.",
};

export const knowledgeSmokeFixture: TestFixtureDefinition = {
  fixtureId: "knowledge-smoke",
  suiteId: "knowledge-smoke",
  title: "Knowledge smoke (read-only)",
  baseUrl: "/",
  commonInput: {},
  metadata: { ui: true },
};

export const knowledgeSignInFixture: TestFixtureDefinition = {
  fixtureId: "knowledge-qa-sign-in",
  suiteId: "knowledge-sign-in",
  title: "QA sign-in with an email code",
  baseUrl: "/",
  commonInput: {},
  // Creates an account in QA's identity on first use: QA only (the run route refuses it on production).
  metadata: { ui: true, destructive: true },
};

const ORIGINS = [
  "const appOrigin = new URL(process.env.TESTORA_TARGET_BASE_URL || 'https://learn.qa.asafarim.site').origin;",
  "const idOrigin = new URL(process.env.TESTORA_TARGET_HUB_URL || 'https://id.qa.asafarim.site').origin;",
].join("\n");

const smokeCases: TestCaseDefinition[] = [
  {
    caseId: "knowledge-health",
    fixtureId: "knowledge-smoke",
    title: "The service answers /health/live as knowledge",
    scriptType: "scripted",
    expected: {},
    script: [
      "const health = await t.eval(() => fetch('/health/live').then(r => r.json().then(b => ({ status: r.status, body: b }))));",
      "await t.expect(health.status).eql(200, 'health/live status');",
      "await t.expect(health.body.ok).ok('health/live should say ok');",
      "await t.expect(health.body.app).eql('knowledge', 'health/live should name the knowledge app');",
      "",
    ].join("\n"),
  },
  {
    caseId: "knowledge-home",
    fixtureId: "knowledge-smoke",
    title: "The public article list renders",
    scriptType: "scripted",
    expected: {},
    script: [
      "await t.navigateTo('/');",
      "await t.expect(Selector('h1').withExactText('Articles').with({ timeout: 30000 }).exists).ok('expected the Articles heading');",
      "await t.expect(Selector('title').innerText).contains('ASafariM Knowledge', 'page title');",
      "",
    ].join("\n"),
  },
  {
    caseId: "knowledge-studio-gate",
    fixtureId: "knowledge-smoke",
    title: "The studio asks a signed-out visitor to sign in",
    scriptType: "scripted",
    expected: {},
    script: [
      "await t.deleteCookies();",
      "await t.navigateTo('/studio');",
      "await t.expect(Selector('[data-testid=\"signin\"]').with({ timeout: 30000 }).exists).ok('expected the sign-in prompt');",
      "await t.expect(Selector('[data-testid=\"signin\"] button[type=\"submit\"]').withText('Sign in').exists).ok('expected a Sign in button');",
      "",
    ].join("\n"),
  },
];

const signInCases: TestCaseDefinition[] = [
  {
    caseId: "knowledge-qa-email-code-sign-in",
    fixtureId: "knowledge-qa-sign-in",
    title: "A synthetic account signs in on QA with a code from the mail sink and returns to Knowledge",
    scriptType: "scripted",
    expected: {},
    script: [
      ORIGINS,
      "const mailOrigin = idOrigin.replace('://id.', '://mail.');",
      "const mailUser = process.env.KNOWLEDGE_QA_MAIL_USER || '';",
      "const mailPassword = process.env.KNOWLEDGE_QA_MAIL_PASSWORD || '';",
      "await t.expect(mailUser.length > 0 && mailPassword.length > 0).ok('KNOWLEDGE_QA_MAIL_USER / KNOWLEDGE_QA_MAIL_PASSWORD are not set: add them to the QA target secrets (Run page).');",
      "const auth = 'Basic ' + Buffer.from(mailUser + ':' + mailPassword).toString('base64');",
      // A fresh synthetic address per run, on the QA domain: nothing real is ever mailed.
      "const email = 'testora+' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '@qa.asafarim.site';",
      "console.log('[testora] Knowledge QA sign-in as ' + email);",
      "",
      "// 1. The studio sends a signed-out visitor to QA's identity.",
      "await t.deleteCookies();",
      "await t.navigateTo(appOrigin + '/studio');",
      "await t.click(Selector('[data-testid=\"signin\"] button[type=\"submit\"]').with({ timeout: 30000 }));",
      "await t.expect(Selector('#email').with({ timeout: 30000 }).exists).ok('expected the identity sign-in form');",
      "await t.expect(await t.eval(() => window.location.origin)).eql(idOrigin, 'sign-in must happen at the target identity');",
      "",
      "// 2. Ask for a code, then read it from the mail sink.",
      "await t.typeText('#email', email, { replace: true });",
      "await t.click(Selector('form[action=\"/login/start\"] button[type=\"submit\"]'));",
      "await t.expect(Selector('#code').with({ timeout: 30000 }).exists).ok('expected the code form');",
      "let code = '';",
      "for (let i = 0; i < 30 && !code; i++) {",
      "  const res = await t.request({ url: mailOrigin + '/api/v1/search?query=' + encodeURIComponent('to:\"' + email + '\"'), headers: { authorization: auth } });",
      "  await t.expect(res.status).eql(200, 'the mail sink API answered ' + res.status + ' (check the QA mail secrets)');",
      "  const messages = (res.body && res.body.messages) || [];",
      "  const m = messages.length ? /(\\d{6})/.exec(messages[0].Subject || '') : null;",
      "  if (m) code = m[1]; else await t.wait(1000);",
      "}",
      "await t.expect(code.length).eql(6, 'no sign-in code arrived in the QA mail sink within 30s');",
      "await t.typeText('#code', code, { replace: true });",
      "await t.click(Selector('form[action=\"/login/verify\"] button[type=\"submit\"]'));",
      "",
      "// 3. Back on Knowledge, signed in: the studio no longer shows the sign-in prompt.",
      "let origin = '';",
      "for (let i = 0; i < 30; i++) { origin = await t.eval(() => window.location.origin); if (origin === appOrigin) break; await t.wait(500); }",
      "await t.expect(origin).eql(appOrigin, 'expected to return to Knowledge after the code');",
      "await t.expect(Selector('[data-testid=\"signin\"]').with({ timeout: 5000 }).exists).notOk('still asked to sign in after a valid code');",
      // A fresh account holds no author role: the studio says so, which proves the session is real.
      "await t.expect(Selector('[data-testid=\"forbidden\"], main').with({ timeout: 30000 }).exists).ok('expected the studio (or its no-access page)');",
      "",
    ].join("\n"),
  },
];

export const knowledgeSuites: TestSuiteDefinition[] = [knowledgeSmokeSuite, knowledgeSignInSuite];
export const knowledgeFixtures: TestFixtureDefinition[] = [knowledgeSmokeFixture, knowledgeSignInFixture];
export const knowledgeCases: TestCaseDefinition[] = [...smokeCases, ...signInCases];
