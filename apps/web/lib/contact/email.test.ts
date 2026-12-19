import { describe, expect, it } from "vitest";
import { buildNotification, escapeHtml, headerLine } from "./email";

describe("notification e-mail", () => {
  it("escapes everything a visitor typed", () => {
    const { html } = buildNotification({
      name: "<img src=x onerror=alert(1)>",
      email: 'a"b@x.test',
      bodyText: "<script>alert(1)</script>",
      files: [{ fileName: "<b>x</b>.pdf", sizeBytes: 3, attached: false }],
    });
    expect(html).not.toMatch(/<(img|script|b)\b/);
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("not attached");
  });
  it("links every file, marks which are attached, and drops non-http links", () => {
    const { html, text } = buildNotification({
      name: "A",
      email: "a@x.test",
      bodyText: "hi",
      files: [
        {
          fileName: "a.pdf",
          sizeBytes: 2048,
          attached: true,
          url: "https://x.test/api/contact/attachments/1",
        },
        {
          fileName: "b.pdf",
          sizeBytes: 30 * 1024 * 1024,
          attached: false,
          url: "javascript:alert(1)",
        },
      ],
    });
    expect(html).toContain(
      '<a href="https://x.test/api/contact/attachments/1">a.pdf</a>'
    );
    expect(html).toContain("(attached)");
    expect(html).not.toContain("javascript:");
    expect(text).toContain("b.pdf (30.0 MB, not attached)");
    expect(text).toContain("Some files are not attached");
  });
  it("escapeHtml and headerLine", () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&#39;"
    );
    expect(headerLine("Hi\r\nBcc: evil@x.test")).toBe("Hi Bcc: evil@x.test");
  });
});
