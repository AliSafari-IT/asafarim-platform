import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));

it("finds the language of the account forms in the regional locale", async () => {
  const { uiLocale } = await import("./i18n-server");
  expect(["nl-BE", "fr-BE", "de-BE", "en-US", "lb-LU", "nl"].map(uiLocale)).toEqual(["nl", "fr", "de", "en", "en", "nl"]);
});
