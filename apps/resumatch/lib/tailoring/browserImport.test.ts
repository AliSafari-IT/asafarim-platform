import { describe, expect, it } from "vitest";
import { buildBookmarklet, MAX_IMPORTED_HTML_CHARACTERS, PAGE_MESSAGE, READY_MESSAGE, readPageMessage } from "./browserImport";

const JOB = "https://www.jobat.be/nl/jobs/software-developer-ai/job_6499729";

describe("readPageMessage", () => {
  const message = (overrides: Record<string, unknown> = {}) => ({
    type: PAGE_MESSAGE,
    url: JOB,
    title: "Software developer AI",
    html: "<html><body>job</body></html>",
    ...overrides,
  });

  it("accepts a page sent from its own origin", () => {
    expect(readPageMessage(message(), "https://www.jobat.be")).toEqual({
      url: JOB,
      title: "Software developer AI",
      html: "<html><body>job</body></html>",
    });
  });

  it("refuses a page claiming another site's URL", () => {
    expect(readPageMessage(message(), "https://evil.example")).toBeNull();
  });

  it("refuses plain http, other message types and malformed fields", () => {
    expect(readPageMessage(message({ url: "http://www.jobat.be/x" }), "http://www.jobat.be")).toBeNull();
    expect(readPageMessage(message({ type: READY_MESSAGE }), "https://www.jobat.be")).toBeNull();
    expect(readPageMessage(message({ html: 42 }), "https://www.jobat.be")).toBeNull();
    expect(readPageMessage(message({ url: "not a url" }), "https://www.jobat.be")).toBeNull();
    expect(readPageMessage(null, "https://www.jobat.be")).toBeNull();
  });

  it("refuses empty and oversized pages", () => {
    expect(readPageMessage(message({ html: "" }), "https://www.jobat.be")).toBeNull();
    expect(
      readPageMessage(message({ html: "x".repeat(MAX_IMPORTED_HTML_CHARACTERS + 1) }), "https://www.jobat.be"),
    ).toBeNull();
  });
});

describe("buildBookmarklet", () => {
  it("is a javascript: URL that only talks to the given origin", () => {
    const code = buildBookmarklet("https://resumatch.asafarim.com");
    expect(code.startsWith("javascript:")).toBe(true);
    expect(code).toContain('var o="https://resumatch.asafarim.com"');
    expect(code).toContain("e.origin!==o");
    expect(code).toContain(",o);");
    // Parses as JavaScript.
    expect(() => new Function(code.slice("javascript:".length))).not.toThrow();
  });

  it("sends the page once the import tab says it is ready", () => {
    const listeners: ((e: unknown) => void)[] = [];
    const posted: [unknown, string][] = [];
    const tab = { postMessage: (data: unknown, origin: string) => posted.push([data, origin]) };
    const fakeWindow = {
      open: (url: string) => (url === "https://resumatch.asafarim.com/tailor/import" ? tab : null),
      addEventListener: (_: string, fn: (e: unknown) => void) => listeners.push(fn),
      removeEventListener: () => undefined,
    };
    const run = new Function("window", "location", "document", buildBookmarklet("https://resumatch.asafarim.com").slice(11));
    run(fakeWindow, { href: JOB }, { title: "T", documentElement: { outerHTML: "<html></html>" } });

    listeners[0]!({ origin: "https://evil.example", source: tab, data: { type: READY_MESSAGE } });
    expect(posted).toHaveLength(0);
    listeners[0]!({ origin: "https://resumatch.asafarim.com", source: tab, data: { type: READY_MESSAGE } });
    expect(posted).toEqual([
      [{ type: PAGE_MESSAGE, url: JOB, title: "T", html: "<html></html>" }, "https://resumatch.asafarim.com"],
    ]);
  });
});
