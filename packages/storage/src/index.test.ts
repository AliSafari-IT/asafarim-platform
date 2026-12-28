import { S3Client } from "@aws-sdk/client-s3";
import { afterEach, describe, it, expect, vi } from "vitest";
import { buildDefaultPublicUrl, objectExists } from "./index";

describe("buildDefaultPublicUrl", () => {
  it("inserts the bucket as a subdomain for a region-only endpoint", () => {
    const url = buildDefaultPublicUrl(
      "https://fra1.digitaloceanspaces.com",
      "asafarim-platform"
    );
    expect(url).toBe("https://asafarim-platform.fra1.digitaloceanspaces.com");
  });

  it("keeps the bucket subdomain when endpoint already includes it", () => {
    const url = buildDefaultPublicUrl(
      "https://asafarim-platform.fra1.digitaloceanspaces.com",
      "asafarim-platform"
    );
    expect(url).toBe("https://asafarim-platform.fra1.digitaloceanspaces.com");
  });

  it("trailing slashes are stripped from the result", () => {
    const url = buildDefaultPublicUrl(
      "https://fra1.digitaloceanspaces.com/",
      "asafarim-platform"
    );
    expect(url).toBe("https://asafarim-platform.fra1.digitaloceanspaces.com");
  });

  it("falls back to path-style when the endpoint is not a valid URL", () => {
    const url = buildDefaultPublicUrl("not-a-url", "asafarim-platform");
    expect(url).toBe("not-a-url/asafarim-platform");
  });
});

describe("objectExists", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  function answer(result: () => Promise<unknown>) {
    vi.stubEnv("STORAGE_ENDPOINT", "https://storage.example.test");
    vi.stubEnv("STORAGE_REGION", "test");
    vi.stubEnv("STORAGE_BUCKET", "bucket");
    vi.stubEnv("STORAGE_ACCESS_KEY", "key");
    vi.stubEnv("STORAGE_SECRET_KEY", "secret");
    vi.stubEnv("STORAGE_PUBLIC_URL", "https://storage.example.test/bucket");
    vi.stubEnv("STORAGE_FORCE_REMOTE", "true");
    return vi.spyOn(S3Client.prototype, "send").mockImplementation(result as never);
  }
  const failure = (httpStatusCode?: number) => Object.assign(new Error("failed"), { $metadata: { httpStatusCode } });

  it("is true for an object, false for a missing one", async () => {
    const send = answer(async () => ({}));
    expect(await objectExists("a")).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    answer(async () => Promise.reject(failure(404)));
    expect(await objectExists("a")).toBe(false);
  });

  it("throws when storage does not say, instead of reporting the object gone", async () => {
    for (const status of [403, 500, 503, undefined]) {
      answer(async () => Promise.reject(failure(status)));
      await expect(objectExists("a")).rejects.toThrow("failed");
    }
  });
});
