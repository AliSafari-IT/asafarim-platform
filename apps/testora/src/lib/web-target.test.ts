import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isWebTarget, mutationBlocked, unitTargetsWeb } from "./web-target";

const unit = (baseUrl: string | undefined, destructive?: boolean) => ({
  fixture: { baseUrl, metadata: destructive === undefined ? {} : { destructive } },
});

describe("isWebTarget", () => {
  it("treats loopback hosts as local", () => {
    assert.equal(isWebTarget("http://localhost:3013"), false);
    assert.equal(isWebTarget("http://127.0.0.1:3000/x"), false);
    assert.equal(isWebTarget("http://app.localhost"), false);
  });
  it("treats anything else, missing or unparseable as web", () => {
    assert.equal(isWebTarget("https://tasks-ai.asafarim.com"), true);
    assert.equal(isWebTarget(undefined), true);
    assert.equal(isWebTarget("not a url"), true);
  });
});

describe("unitTargetsWeb", () => {
  it("is web when the API is web even if the page is local", () => {
    assert.equal(unitTargetsWeb(unit("http://localhost:3013"), "https://api.example.com"), true);
    assert.equal(unitTargetsWeb(unit("http://localhost:3013"), undefined), false);
  });
});

describe("mutationBlocked", () => {
  const web = "https://tasks-ai.asafarim.com";
  it("blocks a destructive fixture on a web target that doesn't allow mutations", () => {
    assert.equal(mutationBlocked(unit(web, true), web, false), true);
  });
  it("lets it run on a web target that allows mutations (an isolated test environment)", () => {
    assert.equal(mutationBlocked(unit(web, true), web, true), false);
  });
  it("always lets it run locally", () => {
    assert.equal(mutationBlocked(unit("http://localhost:3013", true), "http://localhost:3013", false), false);
  });
  it("never blocks a read-only fixture", () => {
    assert.equal(mutationBlocked(unit(web, false), web, false), false);
    assert.equal(mutationBlocked(unit(web), web, false), false);
  });
});
