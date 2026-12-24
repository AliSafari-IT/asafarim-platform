import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../platform-settings", () => ({
  getPlatformSetting: vi.fn(),
}));

import { getPlatformSetting } from "../platform-settings";
import { resolveModelVersion } from "./modelVersion";

beforeEach(() => {
  vi.mocked(getPlatformSetting).mockReset();
});

describe("resolveModelVersion", () => {
  it("uses the admin-console model for openai, with the step's default as fallback", async () => {
    vi.mocked(getPlatformSetting).mockResolvedValue("gpt-4o");
    expect(await resolveModelVersion("openai", "gpt-4o-mini")).toBe("gpt-4o");
    expect(getPlatformSetting).toHaveBeenCalledWith("resumatch.ai.openaiModel", "gpt-4o-mini");
  });

  it("reads the anthropic setting for anthropic", async () => {
    vi.mocked(getPlatformSetting).mockResolvedValue("claude-x");
    expect(await resolveModelVersion("anthropic", "claude-default")).toBe("claude-x");
    expect(getPlatformSetting).toHaveBeenCalledWith("resumatch.ai.anthropicModel", "claude-default");
  });

  it("never asks settings for the fixture provider or an unconfigured placeholder", async () => {
    expect(await resolveModelVersion("fixture", "fixture-job-fit-1")).toBe("fixture-job-fit-1");
    expect(await resolveModelVersion("anthropic", "anthropic-job-fit-unconfigured")).toBe("anthropic-job-fit-unconfigured");
    expect(getPlatformSetting).not.toHaveBeenCalled();
  });
});
