import { describe, expect, it } from "vitest";
import { readJson } from "./readJson";

describe("readJson", () => {
  it("returns the JSON of an answer, whatever its status", async () => {
    expect(await readJson(Response.json({ error: "NOT_FOUND" }, { status: 404 }))).toEqual({ error: "NOT_FOUND" });
  });

  it("returns null for the deploying page and for an empty crash answer", async () => {
    expect(await readJson(new Response("<!doctype html><title>Deploying…</title>", { status: 503 }))).toBeNull();
    expect(await readJson(new Response(null, { status: 500 }))).toBeNull();
  });

  it("still throws when the connection is lost halfway", async () => {
    const body = new ReadableStream({ start: (controller) => controller.error(new TypeError("network error")) });
    await expect(readJson(new Response(body))).rejects.toThrow();
  });
});
