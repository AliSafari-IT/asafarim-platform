import { beforeEach, describe, expect, it, vi } from "vitest";

/** Browser-sent job pages: read like a fetched page, stored as a fetched job. Database-free. */

const create = vi.fn();
const findRecentFetch = vi.fn();
const openDraft = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("../../../../lib/workspace", () => ({ getCurrentWorkspace: async () => ({ id: "ws_1" }) }));
vi.mock("../../../../lib/db/client", () => ({ getJobmatchDb: () => ({ targetJob: { create } }) }));
vi.mock("../../../../lib/tailoring/drafts/store", () => ({
  findRecentFetch: (...args: unknown[]) => findRecentFetch(...args),
  openDraft: (...args: unknown[]) => openDraft(...args),
}));

const { POST } = await import("./route");
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/tailor/import-page", { method: "POST", body: JSON.stringify(body) }));

const URL_ = "https://www.jobat.be/nl/jobs/software-developer-ai/job_6499729";
const description =
  "We are looking for a software developer with experience in TypeScript, Python and machine learning to build AI features for our customers in Brussels. You work in a small team.";
const jobPage = `<html><head><title>Software developer AI</title>
<script type="application/ld+json">${JSON.stringify({
  "@context": "https://schema.org",
  "@type": "JobPosting",
  title: "Software developer AI",
  description: `<p>${description}</p>`,
  hiringOrganization: { "@type": "Organization", name: "Acme" },
})}</script></head><body><nav>Menu</nav></body></html>`;

describe("POST /api/tailor/import-page", () => {
  beforeEach(() => {
    create.mockReset().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: data.id,
      status: data.status,
      title: data.title,
      employer: data.employer,
    }));
    findRecentFetch.mockReset().mockResolvedValue({ id: "old_job" });
    openDraft.mockReset().mockResolvedValue(undefined);
  });

  it("stores the posting under the page's own URL and opens a draft", async () => {
    const res = await post({ url: URL_, html: jobPage });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ status: "FETCHED", title: "Software developer AI", employer: "Acme" });
    const data = create.mock.calls[0]![0].data;
    expect(data).toMatchObject({ workspaceId: "ws_1", sourceUrl: URL_, status: "FETCHED" });
    expect(data.rawText).toContain("TypeScript, Python");
    expect(openDraft).toHaveBeenCalledWith("ws_1", json.id, "old_job");
  });

  it("refuses a URL the server fetch would refuse", async () => {
    expect((await post({ url: "https://localhost/job", html: jobPage })).status).toBe(400);
    expect((await post({ url: "http://www.jobat.be/x", html: jobPage })).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("reports a page with no readable posting", async () => {
    const res = await post({ url: URL_, html: "<html><body>Loading…</body></html>" });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ reasonCode: "NO_READABLE_TEXT" });
    expect(create).not.toHaveBeenCalled();
  });

  it("requires html", async () => {
    expect((await post({ url: URL_ })).status).toBe(400);
  });
});
