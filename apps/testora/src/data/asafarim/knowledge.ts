import type {
  FunctionalRequirementDefinition,
  TestSuiteDefinition,
  TestFixtureDefinition,
  TestCaseDefinition,
} from "@/test-engine/types";
import { KNOWLEDGE_PROJECT_ID } from "@/data/projects";

/**
 * ASafariM Knowledge (asafarim.dev, asafarim-os) — the first app tested the QA way: no Local target, only
 *
 *   - QA (qa.asafarim.dev): a copy of production with its own database and its own sign-in (@asafarim/app-auth on
 *     the same origin, asafarim-os #481; email codes caught by the QA mail sink, mail.qa.asafarim.site). Every
 *     fixture runs here, including the ones that create data; the target allows data-changing fixtures.
 *   - Production (asafarim.dev): read-only fixtures only. The run route refuses the destructive ones.
 *
 * Fixtures use relative paths, so the target decides the origin. See asafarim-os deploy/README.md, "learn.qa.asafarim.site"
 * (now qa.asafarim.dev), for the QA stack and its secrets.
 */
export const knowledgeFR: FunctionalRequirementDefinition = {
  id: KNOWLEDGE_PROJECT_ID,
  projectId: KNOWLEDGE_PROJECT_ID,
  title: "Knowledge · Public reading and sign-in",
  description:
    "ASafariM Knowledge: service health, public reading and search, course and assessment catalogs, studio access, " +
    "and (QA only) a synthetic account signs in with an email code.",
  baseUrl: "https://qa.asafarim.dev",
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
  description: "A synthetic account registers on QA with a code read from QA's mail sink, and is signed in.",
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
  // Creates an account in QA's Knowledge database: QA only (the run route refuses it on production).
  metadata: { ui: true, destructive: true },
};

const ORIGINS = [
  "const appOrigin = new URL(process.env.TESTORA_TARGET_BASE_URL || 'https://qa.asafarim.dev').origin;",
  // The QA mail sink (Mailpit, basic auth). A QA target secret can point elsewhere.
  "const mailOrigin = new URL(process.env.KNOWLEDGE_QA_MAIL_URL || 'https://mail.qa.asafarim.site').origin;",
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
      "await t.expect(Selector('h1').withExactText('Articles').exists).ok('expected the Articles heading', { timeout: 30000 });",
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
      "await t.expect(Selector('[data-testid=\"signin\"]').exists).ok('expected the sign-in prompt', { timeout: 30000 });",
      "await t.expect(Selector('[data-testid=\"signin\"] button[type=\"submit\"]').withText('Sign in').exists).ok('expected a Sign in button');",
      "",
    ].join("\n"),
  },
];

const discoveryCases: TestCaseDefinition[] = [
  {
    caseId: "knowledge-search-open-article",
    fixtureId: "knowledge-smoke",
    title: "Public search returns a published article that a reader can open",
    scriptType: "scripted",
    expected: {},
    script: [
      "const result = await t.eval(async () => {",
      "  const response = await fetch('/api/public/search');",
      "  return { status: response.status, items: (await response.json()).items };",
      "});",
      "await t.expect(result.status).eql(200, 'public search status');",
      "await t.expect(Array.isArray(result.items) && result.items.length > 0).ok('expected published content in the target catalog');",
      "const article = result.items[0];",
      "await t.expect(article.url).match(/^\\/articles\\/[a-z0-9-]+$/, 'published article path');",
      "await t.navigateTo(article.url);",
      "await t.expect(Selector('[data-testid=\"article\"] h1').innerText).eql(article.title, 'published article title', { timeout: 30000 });",
    ].join("\n"),
  },
  {
    caseId: "knowledge-search-empty",
    fixtureId: "knowledge-smoke",
    title: "An unmatched search shows the empty-results message",
    scriptType: "scripted",
    expected: {},
    script: [
      "await t.navigateTo('/search');",
      "await t.typeText(Selector('[data-testid=\"search-q\"]'), 'testoraunmatched' + Date.now(), { replace: true });",
      "await t.click(Selector('[data-testid=\"search-submit\"]'));",
      "await t.expect(Selector('[data-testid=\"no-results\"]').visible).ok('expected the search empty state', { timeout: 30000 });",
    ].join("\n"),
  },
  {
    caseId: "knowledge-missing-article",
    fixtureId: "knowledge-smoke",
    title: "A missing article offers a link back to all articles",
    scriptType: "scripted",
    expected: {},
    script: [
      "await t.navigateTo('/articles/testora-missing-' + Date.now());",
      "await t.click(Selector('[data-testid=\"not-found\"] a').withExactText('All articles').with({ timeout: 30000 }));",
      "await t.expect(Selector('h1').withExactText('Articles').visible).ok('expected to return to the article list', { timeout: 30000 });",
    ].join("\n"),
  },
  {
    caseId: "knowledge-course-catalog",
    fixtureId: "knowledge-smoke",
    title: "Signed-out readers can browse the course catalog",
    scriptType: "scripted",
    expected: {},
    script: [
      "await t.deleteCookies();",
      "await t.navigateTo('/courses');",
      "await t.expect(Selector('h1').withExactText('Courses').visible).ok('expected the course catalog', { timeout: 30000 });",
    ].join("\n"),
  },
  {
    caseId: "knowledge-assessment-catalog",
    fixtureId: "knowledge-smoke",
    title: "Signed-out readers can browse the assessment catalog",
    scriptType: "scripted",
    expected: {},
    script: [
      "await t.deleteCookies();",
      "await t.navigateTo('/assessments');",
      "await t.expect(Selector('h1').withText(/Test what you.ve learned/).visible).ok('expected the assessment catalog', { timeout: 30000 });",
    ].join("\n"),
  },
];

const signInCases: TestCaseDefinition[] = [
  {
    caseId: "knowledge-qa-email-code-sign-in",
    fixtureId: "knowledge-qa-sign-in",
    title: "A synthetic account registers on QA with a code from the mail sink and lands signed in on Knowledge",
    scriptType: "scripted",
    expected: {},
    script: [
      ORIGINS,
      "const mailUser = process.env.KNOWLEDGE_QA_MAIL_USER || '';",
      "const mailPassword = process.env.KNOWLEDGE_QA_MAIL_PASSWORD || '';",
      "await t.expect(mailUser.length > 0 && mailPassword.length > 0).ok('KNOWLEDGE_QA_MAIL_USER / KNOWLEDGE_QA_MAIL_PASSWORD are not set: add them to the QA target secrets (Run page).');",
      "const auth = 'Basic ' + Buffer.from(mailUser + ':' + mailPassword).toString('base64');",
      // A fresh synthetic address per run, on the QA domain: nothing real is ever mailed.
      "const email = 'testora+' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '@qa.asafarim.site';",
      "console.log('[testora] Knowledge QA registration as ' + email);",
      "",
      "// 1. The studio asks a signed-out visitor to sign in, on Knowledge's own origin (app-auth, no identity hop).",
      "await t.deleteCookies();",
      "await t.navigateTo(appOrigin + '/studio');",
      "await t.click(Selector('[data-testid=\"signin\"] button[type=\"submit\"]').with({ timeout: 30000 }));",
      "await t.expect(Selector('[data-testid=\"app-auth-login\"]').exists).ok('expected Knowledge\\'s sign-in page', { timeout: 30000 });",
      "await t.expect(await t.eval(() => window.location.origin)).eql(appOrigin, 'sign-in must stay on the target origin');",
      "",
      "// 2. A new address registers: ask for a code, then read it from the mail sink.",
      "await t.click(Selector('.app-auth-switch a'));",
      "await t.expect(Selector('[data-testid=\"app-auth-register\"]').exists).ok('expected the registration page', { timeout: 30000 });",
      "await t.typeText(Selector('input[name=\"email\"]'), email, { replace: true });",
      "await t.click(Selector('.app-auth-form button[type=\"submit\"]'));",
      "await t.expect(Selector('input.app-auth-code').exists).ok('expected the code form', { timeout: 30000 });",
      "let code = '';",
      "for (let i = 0; i < 30 && !code; i++) {",
      "  const res = await t.request({ url: mailOrigin + '/api/v1/search?query=' + encodeURIComponent('to:\"' + email + '\"'), headers: { authorization: auth } });",
      "  await t.expect(res.status).eql(200, 'the mail sink API answered ' + res.status + ' (check the QA mail secrets)');",
      "  const messages = (res.body && res.body.messages) || [];",
      "  const m = messages.length ? /(\\d{6})/.exec(messages[0].Subject || '') : null;",
      "  if (m) code = m[1]; else await t.wait(1000);",
      "}",
      "await t.expect(code.length).eql(6, 'no code arrived in the QA mail sink within 30s');",
      "await t.typeText(Selector('input.app-auth-code'), code, { replace: true });",
      "await t.click(Selector('.app-auth-form button[type=\"submit\"]'));",
      "",
      "// 3. Signed in, back at the studio: the sign-in prompt is gone.",
      "let path = '';",
      "for (let i = 0; i < 30; i++) { path = await t.eval(() => window.location.pathname); if (path.startsWith('/studio')) break; await t.wait(500); }",
      "await t.expect(path).match(/^\\/studio/, 'expected to return to the studio after the code');",
      "await t.expect(Selector('[data-testid=\"signin\"]').exists).notOk('still asked to sign in after a valid code', { timeout: 5000 });",
      // A fresh account holds no author role: the studio says so, which proves the session is real.
      "await t.expect(Selector('[data-testid=\"forbidden\"], main').exists).ok('expected the studio (or its no-access page)', { timeout: 30000 });",
      "",
    ].join("\n"),
  },
];

export const knowledgeSuites: TestSuiteDefinition[] = [knowledgeSmokeSuite, knowledgeSignInSuite];
export const knowledgeFixtures: TestFixtureDefinition[] = [knowledgeSmokeFixture, knowledgeSignInFixture];
export const knowledgeCases: TestCaseDefinition[] = [...smokeCases, ...discoveryCases, ...signInCases];
