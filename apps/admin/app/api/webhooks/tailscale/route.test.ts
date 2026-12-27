import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../../../lib/audit", () => ({ writeAuditEvent: vi.fn() }));
vi.mock("../../../../lib/server/discord-notify", () => ({ notifyDiscord: vi.fn() }));

import { revalidatePath } from "next/cache";
import { writeAuditEvent } from "../../../../lib/audit";
import { notifyDiscord } from "../../../../lib/server/discord-notify";
import { POST } from "./route";

const SECRET = "test-signing-secret";

const testEvent = {
  timestamp: "2026-12-27T12:00:00Z",
  version: 1,
  type: "test",
  tailnet: "example.com",
  message: "This is a test event",
  data: null,
};
const nodeCreated = {
  ...testEvent,
  type: "nodeCreated",
  message: "Node laptop.example.ts.net created",
  data: { nodeID: "nTEST", deviceName: "laptop.example.ts.net" },
};

function request(payload: unknown, { secret = SECRET, ageSeconds = 0 } = {}) {
  const body = JSON.stringify(payload);
  const t = Math.floor(Date.now() / 1000) - ageSeconds;
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return new Request("https://admin.test/api/webhooks/tailscale", {
    method: "POST",
    headers: { "Tailscale-Webhook-Signature": `t=${t},v1=${v1}` },
    body,
  });
}

beforeEach(() => {
  process.env.TAILSCALE_WEBHOOK_SECRET = SECRET;
  vi.clearAllMocks();
});
afterEach(() => {
  delete process.env.TAILSCALE_WEBHOOK_SECRET;
});

describe("POST /api/webhooks/tailscale", () => {
  it("records Tailscale's test event, which has no data", async () => {
    expect((await POST(request([testEvent]))).status).toBe(200);
    expect(writeAuditEvent).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ action: "tailscale.test", entityId: "unknown" })
    );
    expect(notifyDiscord).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("handles every event in one request", async () => {
    expect((await POST(request([testEvent, nodeCreated]))).status).toBe(200);
    expect(writeAuditEvent).toHaveBeenCalledTimes(2);
    expect(writeAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: "tailscale.nodeCreated", entityId: "nTEST" })
    );
    expect(notifyDiscord).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("laptop.example.ts.net")
    );
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/devices");
  });

  it("refuses a wrong secret, an old request and a missing signature", async () => {
    const unsigned = new Request("https://admin.test/", { method: "POST", body: "[]" });
    for (const req of [
      request([testEvent], { secret: "another-secret" }),
      request([testEvent], { ageSeconds: 600 }),
      unsigned,
    ]) {
      expect((await POST(req)).status).toBe(400);
    }
    expect(writeAuditEvent).not.toHaveBeenCalled();
  });

  it("refuses a signed body that is not a list of events", async () => {
    expect((await POST(request(testEvent))).status).toBe(400);
    expect((await POST(request([null]))).status).toBe(400);
    expect(writeAuditEvent).not.toHaveBeenCalled();
  });
});
