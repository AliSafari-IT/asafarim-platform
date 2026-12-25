import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { renderEmail, starterTexts } from "@asafarim/email-templates";
import type { Session } from "next-auth";
import { isAllowed } from "../access-policy";
import { emailAdminActor } from "./admin-access";
import { testoraEmailBrand } from "./brand";
import { TESTORA_EMAIL_CATALOG, type TestoraSystemEmail } from "./catalog";
import { appAuthAddress, claimWelcome, identityAddress, summarizeReports, type Queryable } from "./recipients";

const brand = testoraEmailBrand("https://testora.cloud");

function render(key: TestoraSystemEmail, variables: Record<string, string>, name = "") {
  const spec = TESTORA_EMAIL_CATALOG.system[key];
  return renderEmail({
    catalog: TESTORA_EMAIL_CATALOG,
    brand,
    category: "system",
    locale: "en",
    texts: starterTexts(TESTORA_EMAIL_CATALOG, key),
    name,
    variables,
    linkVariables: Object.entries(TESTORA_EMAIL_CATALOG.variables)
      .filter(([v, s]) => s.link && spec.variables.includes(v as never))
      .map(([v]) => v),
    look: { tone: spec.tone ?? "none", logoMode: "default", logoSize: 120 },
    reason: spec.reason,
  });
}

describe("Testora system e-mails", () => {
  test("welcome reads well without a name and links to the dashboard", () => {
    const mail = render("welcome", {});
    assert.equal(mail.subject, "Welcome to Testora");
    assert.match(mail.text, /^Hi,/m);
    assert.match(mail.html, /href="https:\/\/testora\.cloud\/dashboard"/);
  });

  test("role request decided carries the role and the decision", () => {
    const mail = render("access_request_decided", { role: "Tester", decision: "approved" });
    assert.equal(mail.subject, "Your Tester request was approved");
    assert.match(mail.text, /approved/);
  });

  test("run finished shows the counts and links to the results", () => {
    const mail = render("run_finished", {
      run_label: "Checkout",
      run_outcome: "failed",
      passed: "11",
      failed: "1",
      total: "12",
      run_url: "https://testora.cloud/results",
    });
    assert.equal(mail.subject, "Test run failed: Checkout");
    assert.match(mail.text, /Passed: 11/);
    assert.match(mail.html, /href="https:\/\/testora\.cloud\/results"/);
  });

  test("every mail can be switched off", () => {
    for (const key of TESTORA_EMAIL_CATALOG.systemKeys) assert.notEqual(TESTORA_EMAIL_CATALOG.system[key].canSwitchOff, false);
  });
});

describe("recipients", () => {
  const fake = (rows: Record<string, unknown>[]): Queryable & { calls: unknown[][] } => {
    const calls: unknown[][] = [];
    return {
      calls,
      async query<R>(_sql: string, params?: unknown[]) {
        calls.push(params ?? []);
        return { rows: rows as R[] };
      },
    };
  };
  const ID = "22222222-2222-4222-8222-222222222222";

  test("an app-auth id is looked up; anything else never reaches the database", async () => {
    const db = fake([{ email: "ada@example.test" }]);
    assert.equal(await appAuthAddress(db, ID), "ada@example.test");
    assert.equal(await appAuthAddress(db, "ckhubera0000000000000001"), null);
    assert.equal(await appAuthAddress(db, null), null);
    assert.equal(db.calls.length, 1);
  });

  test("only Testora's own identities have an address", async () => {
    const db = fake([{ email: "ada@example.test" }]);
    assert.equal(await identityAddress(db, { iss: "https://testora.cloud", sub: ID }, "https://testora.cloud"), "ada@example.test");
    assert.equal(await identityAddress(db, { iss: "https://id.asafarim.site", sub: ID }, "https://testora.cloud"), null);
    assert.equal(await identityAddress(db, { iss: "https://testora.cloud", sub: ID }, null), null);
  });

  test("a welcome claim needs a real account id", async () => {
    assert.equal(await claimWelcome(fake([]), "not-a-uuid", 24), false);
    assert.equal(await claimWelcome(fake([{ recipient: ID }]), ID, 24), true);
    assert.equal(await claimWelcome(fake([]), ID, 24), false);
  });

  test("summarizeReports counts passed and failed/errored cases", () => {
    assert.deepEqual(summarizeReports([{ status: "passed" }, { status: "failed" }, { status: "error" }, { status: "skipped" }]), {
      passed: 1,
      failed: 2,
      total: 4,
    });
    assert.deepEqual(summarizeReports(undefined), { passed: 0, failed: 0, total: 0 });
  });
});

describe("e-mail editor access", () => {
  const session = (roles: string[], isActive = true) => ({ user: { id: "u1", roles, isActive }, expires: "" }) as unknown as Session;

  test("admins and superadmins only", () => {
    assert.deepEqual(emailAdminActor(session(["admin"])), { type: "testora_user", id: "u1" });
    assert.ok(emailAdminActor(session(["superadmin"])));
    assert.equal(emailAdminActor(session(["tester"])), null);
    assert.equal(emailAdminActor(session(["admin"], false)), null);
    assert.equal(emailAdminActor(null), null);
  });

  test("the proxy keeps the API to admins, reads included", () => {
    for (const method of ["GET", "POST", "PUT", "DELETE"]) {
      assert.equal(isAllowed({ pathname: "/api/emails/templates", method, roles: ["tester"] }), false, method);
      assert.equal(isAllowed({ pathname: "/api/emails/templates", method, roles: ["admin"] }), true, method);
    }
  });
});
