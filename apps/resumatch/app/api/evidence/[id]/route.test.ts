import { beforeEach, describe, expect, it, vi } from "vitest";

const reviseEvidence = vi.fn();
vi.mock("../../../../lib/evidence/store", () => ({ reviseEvidence, deleteEvidence: vi.fn(), evidenceDeletionImpact: vi.fn() }));
vi.mock("../../../../lib/workspace", () => ({ getCurrentWorkspace: async () => ({ id: "ws_1" }) }));

const { PUT } = await import("./route");

const edit = { kind: "ACHIEVEMENT", title: "Faster checkout", detail: "Cut it by 30%.", experienceRef: null, scope: "BACKGROUND", confirm: true };
const put = (body: unknown) =>
  PUT(new Request("http://localhost/api/evidence/ev_1", { method: "PUT", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "ev_1" }) });

describe("PUT /api/evidence/[id]", () => {
  beforeEach(() => reviseEvidence.mockReset());

  it("passes on the revision and the status the candidate saw", async () => {
    reviseEvidence.mockResolvedValue({ ok: true, id: "ev_1", revisionId: "rev_2" });
    expect((await put({ ...edit, baseRevisionId: "rev_1", baseStatus: "CONFIRMED" })).status).toBe(200);
    expect(reviseEvidence.mock.calls[0]!.slice(0, 3)).toEqual(["ws_1", "ev_1", { revisionId: "rev_1", status: "CONFIRMED" }]);
  });

  it("answers 409 EVIDENCE_STALE when the item changed since", async () => {
    reviseEvidence.mockResolvedValue({ ok: false, error: "stale" });
    const res = await put({ ...edit, baseRevisionId: "rev_1", baseStatus: "DRAFT" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "EVIDENCE_STALE" });
  });

  it.each([undefined, null, "draft"])("refuses a missing or unknown baseStatus (%s)", async (baseStatus) => {
    const res = await put({ ...edit, baseRevisionId: "rev_1", baseStatus });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "EVIDENCE_INVALID", field: "baseStatus" });
    expect(reviseEvidence).not.toHaveBeenCalled();
  });
});
