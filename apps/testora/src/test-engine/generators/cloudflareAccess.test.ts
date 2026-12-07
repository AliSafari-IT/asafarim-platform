import assert from "node:assert/strict";
import { test } from "node:test";
import { specEnvPrelude, userAgentHook } from "./testGenerator";

/** Runs the generated prelude + hook and returns the headers one request ends up with. */
async function headersFor(env: Record<string, string | undefined>, url: string): Promise<Record<string, string>> {
  const code = [
    specEnvPrelude(env),
    userAgentHook("Testora-Test"),
    "return __testoraUserAgent;",
  ].join("\n");
  class RequestHook {}
  const hook = new Function("RequestHook", code)(RequestHook) as { onRequest(e: unknown): Promise<void> };
  const requestOptions = { url, headers: {} as Record<string, string> };
  await hook.onRequest({ requestOptions });
  return requestOptions.headers;
}

const token = { CF_ACCESS_CLIENT_ID: "id.access", CF_ACCESS_CLIENT_SECRET: "s3cret" };

test("a target with a service token sends it to its own origin", async () => {
  const headers = await headersFor(
    { ...token, TESTORA_TARGET_BASE_URL: "https://qa.asafarim.dev" },
    "https://qa.asafarim.dev/health/live",
  );
  assert.equal(headers["cf-access-client-id"], "id.access");
  assert.equal(headers["cf-access-client-secret"], "s3cret");
  assert.equal(headers["user-agent"], "Testora-Test");
});

test("the token goes to the API and Hub origins too, never to another origin", async () => {
  const env = {
    ...token,
    TESTORA_TARGET_BASE_URL: "https://qa.asafarim.dev",
    TESTORA_TARGET_API_URL: "https://api.qa.test/v1",
    TESTORA_TARGET_HUB_URL: "https://hub.qa.test",
  };
  assert.equal((await headersFor(env, "https://api.qa.test/v1/x"))["cf-access-client-id"], "id.access");
  assert.equal((await headersFor(env, "https://hub.qa.test/"))["cf-access-client-id"], "id.access");
  const other = await headersFor(env, "https://cdn.example.com/lib.js");
  assert.equal(other["cf-access-client-id"], undefined);
  assert.equal(other["cf-access-client-secret"], undefined);
});

test("nothing is sent unless both halves of the token are set", async () => {
  const base = { TESTORA_TARGET_BASE_URL: "https://qa.asafarim.dev" };
  for (const env of [base, { ...base, CF_ACCESS_CLIENT_ID: "id.access" }, { ...base, CF_ACCESS_CLIENT_SECRET: "s3cret" }]) {
    const headers = await headersFor(env, "https://qa.asafarim.dev/");
    assert.equal(headers["cf-access-client-id"], undefined);
    assert.equal(headers["cf-access-client-secret"], undefined);
  }
});
