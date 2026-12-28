import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

vi.mock("next-auth/jwt", () => ({ getToken: vi.fn().mockResolvedValue(null) }));

import { proxy } from "./proxy";

const status = async (path: string) =>
  (await proxy(new NextRequest(new URL(path, "https://admin.test"), { method: "POST" }))).status;

it("lets Tailscale reach its webhook without a session, and nothing else beside it", async () => {
  expect(await status("/api/webhooks/tailscale")).toBe(200);
  expect(await status("/api/webhooks")).toBe(401);
  expect(await status("/api/webhooks/other")).toBe(401);
});
