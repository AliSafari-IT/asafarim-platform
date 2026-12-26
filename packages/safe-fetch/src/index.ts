/**
 * `fetch` for addresses a user supplied.
 *
 * Checking the host name alone is not enough: a public name can point at a
 * private address, and can change its answer between a check and the
 * connection. Here the lookup that the connection itself uses does the
 * checking, so the address that was approved is the one connected to.
 *
 * - https only;
 * - every address the name resolves to must be public;
 * - redirects are never followed: the 3xx response is returned, and a caller
 *   that wants to follow it calls `safeFetch` again for the next hop;
 * - the body is cut off at `maxBytes`, counted after decompression.
 */
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import type { IncomingMessage } from "node:http";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import type { Readable, Transform } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

/** The URL, or an address its host resolves to, is not public. */
export class AddressNotAllowedError extends Error {
  constructor() {
    super("The address is not a public https address.");
    this.name = "AddressNotAllowedError";
  }
}

export class ResponseTooLargeError extends Error {
  constructor() {
    super("The response is over the size limit.");
    this.name = "ResponseTooLargeError";
  }
}

const NOT_PUBLIC_IPV4 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT, also Tailscale
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3], // multicast, reserved, broadcast
] as const) {
  NOT_PUBLIC_IPV4.addSubnet(network, prefix, "ipv4");
}

/** Everything routable is in 2000::/3, minus the special ranges inside it. */
const GLOBAL_IPV6 = new BlockList();
GLOBAL_IPV6.addSubnet("2000::", 3, "ipv6");
const NOT_PUBLIC_IPV6 = new BlockList();
NOT_PUBLIC_IPV6.addSubnet("2001::", 23, "ipv6"); // protocol assignments, Teredo
NOT_PUBLIC_IPV6.addSubnet("2001:db8::", 32, "ipv6");
NOT_PUBLIC_IPV6.addSubnet("2002::", 16, "ipv6"); // 6to4: any IPv4 address inside
NOT_PUBLIC_IPV6.addSubnet("3fff::", 20, "ipv6");

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !NOT_PUBLIC_IPV4.check(address, "ipv4");
    case 6:
      return GLOBAL_IPV6.check(address, "ipv6") && !NOT_PUBLIC_IPV6.check(address, "ipv6");
    default:
      return false;
  }
}

/**
 * Whether a URL could be fetched, judged without the network: for refusing a
 * bad address when it is entered. `safeFetch` still decides at request time.
 */
export function isPublicHttpsUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (isIP(host)) return isPublicAddress(host);
  // Names without a dot are containers or machines on the local network.
  return host.includes(".") && !/\.(localhost|local|internal|lan|home\.arpa)$/.test(host);
}

export type Resolver = (
  host: string,
  options: { all: true },
  callback: (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void
) => void;

/** A `lookup` for net.connect that fails unless every answer is public. */
export function publicLookup(resolve: Resolver = dnsLookup): LookupFunction {
  return (host, options, callback) => {
    resolve(host, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, "", 0);
      if (addresses.length === 0 || !addresses.every((entry) => isPublicAddress(entry.address))) {
        return callback(new AddressNotAllowedError(), "", 0);
      }
      if (options.all) callback(null, addresses);
      else callback(null, addresses[0]!.address, addresses[0]!.family);
    });
  };
}

export interface SafeFetchInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  /** For the whole request, body included. Default 10 s. */
  timeoutMs?: number;
  /** Default 1 MB. */
  maxBytes?: number;
  /** Only the status and headers matter: don't read the body, whatever its size. */
  ignoreBody?: boolean;
}

const DECODERS: Record<string, () => Transform> = {
  gzip: createGunzip,
  "x-gzip": createGunzip,
  deflate: createInflate,
  br: createBrotliDecompress,
};

/** Undoes the content codings, last applied first. */
function decoded(response: IncomingMessage): Readable {
  const codings = (response.headers["content-encoding"] ?? "")
    .toLowerCase()
    .split(",")
    .map((coding) => coding.trim())
    .filter((coding) => coding && coding !== "identity");
  return codings.reduceRight<Readable>((source, coding) => {
    if (!Object.hasOwn(DECODERS, coding)) throw new Error("The response has an unknown encoding.");
    const decoder = DECODERS[coding]!();
    source.on("error", (error) => decoder.destroy(error));
    return source.pipe(decoder);
  }, response);
}

async function readBody(response: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of decoded(response) as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > maxBytes) throw new ResponseTooLargeError();
      chunks.push(chunk);
    }
  } finally {
    response.destroy();
  }
  return Buffer.concat(chunks);
}

/** Headers that describe the encoded body, which the caller never sees. */
const DROPPED_RESPONSE_HEADERS = new Set(["content-encoding", "content-length", "transfer-encoding"]);
const NULL_BODY_STATUS = new Set([204, 205, 304]);

export async function safeFetch(url: string, init: SafeFetchInit = {}): Promise<Response> {
  if (!isPublicHttpsUrl(url)) throw new AddressNotAllowedError();
  const { method = "GET", headers = {}, body, timeoutMs = 10_000, maxBytes = 1_000_000 } = init;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;

  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const req = request(
      url,
      {
        method,
        headers: {
          ...headers,
          "accept-encoding": "gzip, deflate, br",
          ...(body === undefined ? {} : { "content-length": String(Buffer.byteLength(body)) }),
        },
        lookup: publicLookup(),
        signal,
        // A pooled connection would skip the lookup.
        agent: false,
      },
      resolve
    );
    req.on("error", reject);
    req.end(body);
  });

  let data: Buffer | null = null;
  if (init.ignoreBody) {
    // Closing it early may still raise an error that no longer matters.
    response.on("error", () => {});
    response.destroy();
  } else {
    if (Number(response.headers["content-length"]) > maxBytes) {
      response.destroy();
      throw new ResponseTooLargeError();
    }
    try {
      data = await readBody(response, maxBytes);
    } catch (error) {
      // Once headers are in, an abort shows up as a lost connection.
      if (signal.aborted) throw new DOMException("The request was aborted.", "AbortError");
      throw error;
    }
  }

  const out = new Headers();
  for (const [name, value] of Object.entries(response.headers)) {
    if (value === undefined || DROPPED_RESPONSE_HEADERS.has(name)) continue;
    for (const item of Array.isArray(value) ? value : [value]) out.append(name, item);
  }
  const status = response.statusCode!;
  return new Response(data === null || NULL_BODY_STATUS.has(status) ? null : new Uint8Array(data), { status, headers: out });
}
