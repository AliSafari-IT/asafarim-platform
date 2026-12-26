import type { LookupAddress } from "node:dns";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("node:https", () => ({ request }));

import { isPublicAddress, isPublicHttpsUrl, publicLookup, safeFetch, type Resolver } from "./index";

describe("isPublicAddress", () => {
  it.each(["93.184.216.34", "1.1.1.1", "172.32.0.1", "100.128.0.1", "2606:4700::1111", "2a00:1450:400e::5"])(
    "allows %s",
    (address) => expect(isPublicAddress(address)).toBe(true)
  );

  it.each([
    "0.0.0.0", "10.0.0.5", "100.100.1.1", "127.0.0.1", "169.254.169.254", "172.18.0.4", "192.168.1.1",
    "224.0.0.1", "255.255.255.255", "::", "::1", "::ffff:10.0.0.5", "::ffff:a9fe:a9fe", "64:ff9b::a00:5",
    "fc00::1", "fd12::1", "fe80::1", "ff02::1", "2002:a00:5::1", "2001:db8::1", "localhost", "",
  ])("refuses %j", (address) => expect(isPublicAddress(address)).toBe(false));
});

describe("isPublicHttpsUrl", () => {
  it.each(["https://example.com/hook?x=1", "https://example.com:8443/", "https://fd-shop.example.com/", "https://1.1.1.1/"])(
    "allows %s",
    (url) => expect(isPublicHttpsUrl(url)).toBe(true)
  );

  it.each([
    "http://example.com/", "https://redis/", "https://localhost/", "https://a.internal/", "https://a.internal./",
    "https://user:pw@example.com/", "https://127.0.0.1/", "https://2130706433/", "https://0x7f.1/", "https://[::1]/",
    "https://[::ffff:10.0.0.5]/", "file:///etc/passwd", "nonsense",
  ])("refuses %s", (url) => expect(isPublicHttpsUrl(url)).toBe(false));
});

describe("publicLookup", () => {
  const answering = (...addresses: string[]): Resolver => (_host, _options, callback) =>
    callback(null, addresses.map((address): LookupAddress => ({ address, family: address.includes(":") ? 6 : 4 })));
  const run = (resolver: Resolver, all: boolean) =>
    new Promise<unknown[]>((resolve) => publicLookup(resolver)("example.com", { all }, (...args) => resolve(args)));

  it("hands the connection the address it checked", async () => {
    expect(await run(answering("93.184.216.34"), false)).toEqual([null, "93.184.216.34", 4]);
    expect(await run(answering("93.184.216.34"), true)).toEqual([null, [{ address: "93.184.216.34", family: 4 }]]);
  });

  it("refuses a public name when any of its addresses is private", async () => {
    for (const all of [true, false]) {
      const [error] = await run(answering("93.184.216.34", "172.18.0.4"), all);
      expect(error).toMatchObject({ name: "AddressNotAllowedError" });
    }
    expect((await run(answering(), true))[0]).toMatchObject({ name: "AddressNotAllowedError" });
  });
});

describe("safeFetch", () => {
  const respond = (statusCode: number, headers: Record<string, string>, body: Buffer | string = "") =>
    request.mockImplementation((_url, _options, onResponse) => {
      const response = Object.assign(new PassThrough(), { statusCode, headers });
      return Object.assign(new EventEmitter(), {
        end: () => {
          onResponse(response);
          response.end(body);
        },
      });
    });
  beforeEach(() => request.mockReset());

  it("never connects to a private address or over http", async () => {
    await expect(safeFetch("https://127.0.0.1/")).rejects.toMatchObject({ name: "AddressNotAllowedError" });
    await expect(safeFetch("http://example.com/")).rejects.toMatchObject({ name: "AddressNotAllowedError" });
    expect(request).not.toHaveBeenCalled();
  });

  it("returns the decoded response", async () => {
    respond(200, { "content-type": "text/plain", "content-encoding": "gzip" }, gzipSync("héllo"));
    const response = await safeFetch("https://example.com/", { method: "POST", body: "é" });
    expect([response.status, response.headers.get("content-type"), await response.text()]).toEqual([200, "text/plain", "héllo"]);
    expect(request.mock.calls[0]![1]).toMatchObject({ method: "POST", agent: false, headers: { "content-length": "2" } });
    expect(request.mock.calls[0]![1].lookup).toBeTypeOf("function");
  });

  it("returns a redirect instead of following it", async () => {
    respond(302, { location: "https://10.0.0.5/" });
    const response = await safeFetch("https://example.com/");
    expect([response.status, response.headers.get("location")]).toEqual([302, "https://10.0.0.5/"]);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("copes with a status that has no body", async () => {
    respond(204, {});
    expect((await safeFetch("https://example.com/")).status).toBe(204);
  });

  it("stops at the size limit, declared or not, after decompression", async () => {
    const tooLarge = { name: "ResponseTooLargeError" };
    respond(200, { "content-length": "2000" }, "x".repeat(2000));
    await expect(safeFetch("https://example.com/", { maxBytes: 1000 })).rejects.toMatchObject(tooLarge);
    respond(200, { "content-encoding": "gzip" }, gzipSync("x".repeat(2000)));
    await expect(safeFetch("https://example.com/", { maxBytes: 1000 })).rejects.toMatchObject(tooLarge);
  });

  it("undoes several encodings, and refuses one it doesn't know", async () => {
    respond(200, { "content-encoding": "gzip, br" }, brotliCompressSync(gzipSync("héllo")));
    expect(await (await safeFetch("https://example.com/")).text()).toBe("héllo");
    respond(200, { "content-encoding": "zstd" }, "x");
    await expect(safeFetch("https://example.com/")).rejects.toThrow("unknown encoding");
  });

  it("can go by the status alone, whatever the body", async () => {
    respond(200, { "content-length": "5000000", "content-encoding": "zstd" }, "x");
    expect((await safeFetch("https://example.com/", { ignoreBody: true })).ok).toBe(true);
  });

  it("reports an abort as one, also while the body is coming in", async () => {
    const respondWithLostBody = (abort: () => void) =>
      request.mockImplementation((_url, _options, onResponse) => {
        const response = Object.assign(new PassThrough(), { statusCode: 200, headers: {} });
        return Object.assign(new EventEmitter(), {
          end: () => {
            onResponse(response);
            setTimeout(() => {
              abort();
              response.destroy(Object.assign(new Error("aborted"), { code: "ECONNRESET" }));
            }, 5);
          },
        });
      });
    const controller = new AbortController();
    respondWithLostBody(() => controller.abort());
    await expect(safeFetch("https://example.com/", { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    respondWithLostBody(() => {});
    await expect(safeFetch("https://example.com/")).rejects.toMatchObject({ code: "ECONNRESET" });
  });
});
