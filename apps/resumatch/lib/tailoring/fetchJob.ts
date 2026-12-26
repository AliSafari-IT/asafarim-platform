import "server-only";
import { safeFetch } from "@asafarim/safe-fetch";
import { normalizeWhitespace } from "../extraction/text";
import { assessFetchQuality, type FetchQuality } from "./fetchQuality";
import { decodeHtmlEntities, extractJobPostingStructuredData } from "./jobPostingJsonLd";

/**
 * Single job-URL fetch + extraction for the CV-tailoring flow.
 *
 * ResuMatch does not aggregate job postings — a candidate pastes one URL
 * they intend to apply to, and this module fetches exactly that one page.
 * The SSRF posture below is ported from the old matching product's `lib/ingestion/`
 * (authorization.ts + http.ts): even though there is no source registry or
 * agreement to check anymore, an outbound request built from user-supplied
 * input is still a server-side request forgery vector, so the same
 * public-HTTPS-only / no-redirect / size-capped / timeout-bounded posture
 * applies here as directly as it did to a connector endpoint.
 */

export const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
export const REQUEST_TIMEOUT_MS = 15_000;
export const USER_AGENT = "ResuMatch/1.0 (+https://resumatch.asafarim.com)";

/**
 * Hosts that must never be fetched, whatever a candidate pastes (mirrors
 * the old product's JM-030 rule). A pasted URL is user-supplied input, which makes
 * it a server-side request forgery vector: point it at the cloud metadata
 * service and the fetch returns credentials on the attacker's behalf.
 */
const BLOCKED_HOSTNAMES = new Set(["localhost", "metadata.google.internal", "metadata.goog"]);

/** Private, loopback, link-local and carrier-grade NAT ranges. */
const BLOCKED_IPV4 =
  /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

export function isPublicHttpsUrl(candidate: string): boolean {
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return false;
  }

  // HTTPS only. A page fetched over plaintext can be rewritten in transit,
  // and its content is fed to an AI prompt.
  if (url.protocol !== "https:") return false;

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTNAMES.has(hostname)) return false;
  if (hostname.endsWith(".localhost") || hostname.endsWith(".internal")) return false;

  // IPv6 loopback and unique-local.
  if (hostname === "::1" || hostname.startsWith("fc") || hostname.startsWith("fd")) return false;

  if (BLOCKED_IPV4.test(hostname)) return false;

  // A bare hostname with no dot is an internal name on most networks.
  if (!hostname.includes(".") && !hostname.includes(":")) return false;

  return true;
}

export type JobFetchResult =
  | {
      ok: true;
      rawText: string;
      title: string | null;
      employer: string | null;
      /** Whether the page looks like a real, complete posting (#520). A
       *  warning for the candidate, never a refusal. */
      quality: FetchQuality;
    }
  | {
      ok: false;
      reasonCode: JobFetchRefusal;
      /** Only on `NO_READABLE_TEXT`: what the page did contain (#521). Used
       *  to ground a later AI or render tier, never shown or stored. */
      evidence?: PageEvidence;
    };

/**
 * What a page that was fetched but could not be read still says about
 * itself (#521): its own title/employer metadata, the little body text it
 * had, and the whole page (meta tags, JSON-LD, body) as plain text for
 * checking an AI tier's claims against.
 */
export interface PageEvidence {
  title: string | null;
  employer: string | null;
  text: string;
  pageText: string;
}

/** Cap on `PageEvidence.pageText`: enough for any real page's metadata. */
export const MAX_EVIDENCE_CHARACTERS = 50_000;

export type JobFetchRefusal =
  | "URL_NOT_ALLOWED"
  | "REDIRECT_REFUSED"
  | "RESPONSE_TOO_LARGE"
  | "TIMEOUT"
  | "BOT_BLOCKED"
  | "HTTP_ERROR"
  | "NETWORK_ERROR"
  | "NO_READABLE_TEXT";

export async function fetchJobPosting(
  url: string,
  // Refuses a public name that points at a private address, on the connection
  // itself. Never follows redirects.
  fetchImpl: (url: string, init: RequestInit & { headers: Record<string, string> }) => Promise<Response> = (target, init) =>
    safeFetch(target, {
      headers: init.headers,
      signal: init.signal ?? undefined,
      timeoutMs: REQUEST_TIMEOUT_MS,
      maxBytes: MAX_RESPONSE_BYTES,
    }),
): Promise<JobFetchResult> {
  if (!isPublicHttpsUrl(url)) return { ok: false, reasonCode: "URL_NOT_ALLOWED" };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let html: string;
  try {
    const response = await fetchImpl(url, {
      headers: { accept: "text/html", "user-agent": USER_AGENT },
      // Not "follow": a redirect from a permitted host to a private address
      // is the standard SSRF bypass, and re-validating each hop is more
      // moving parts than refusing outright.
      redirect: "manual",
      signal: controller.signal,
    });

    if (response.status >= 300 && response.status < 400) {
      return { ok: false, reasonCode: "REDIRECT_REFUSED" };
    }
    if (response.status === 403 || response.status === 429) {
      return { ok: false, reasonCode: "BOT_BLOCKED" };
    }
    if (!response.ok) return { ok: false, reasonCode: "HTTP_ERROR" };

    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
      return { ok: false, reasonCode: "RESPONSE_TOO_LARGE" };
    }

    html = await response.text();
    if (html.length > MAX_RESPONSE_BYTES) {
      return { ok: false, reasonCode: "RESPONSE_TOO_LARGE" };
    }
  } catch (error) {
    // The error itself is never surfaced or logged: fetch errors can embed
    // the full URL, and a pasted job URL is candidate-supplied data.
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, reasonCode: "TIMEOUT" };
    }
    if (error instanceof Error && error.name === "ResponseTooLargeError") {
      return { ok: false, reasonCode: "RESPONSE_TOO_LARGE" };
    }
    if (error instanceof Error && error.name === "AddressNotAllowedError") {
      return { ok: false, reasonCode: "URL_NOT_ALLOWED" };
    }
    return { ok: false, reasonCode: "NETWORK_ERROR" };
  } finally {
    clearTimeout(timer);
  }

  return readJobPage(html);
}

/**
 * Turns one page's HTML into a fetch result. Shared by the plain GET and
 * the headless render tier (#518), so both read a page the same way.
 */
export function readJobPage(html: string): JobFetchResult {
  // Structured JobPosting data (#516), when the page has it, is a better
  // signal than the og:/<title> tags and the whole-page strip. Each field
  // falls back on its own, so a posting with a title but no usable
  // description still gets the page text.
  const structured = extractJobPostingStructuredData(html);
  const structuredText = structured?.descriptionHtml
    ? readableDescription(structured.descriptionHtml)
    : "";

  const fromStructuredData = structuredText.length >= MIN_USEFUL_CHARACTERS;
  const rawText = fromStructuredData ? structuredText : extractReadableText(html);
  const title = structured?.title ?? extractTitle(html);
  const employer = structured?.employer ?? extractEmployer(html);
  if (rawText.length < MIN_USEFUL_CHARACTERS) {
    return {
      ok: false,
      reasonCode: "NO_READABLE_TEXT",
      evidence: { title, employer, text: rawText, pageText: pageGroundingText(html) },
    };
  }

  return {
    ok: true,
    rawText,
    title,
    employer,
    quality: assessFetchQuality({ rawText, title, employer, fromStructuredData }),
  };
}

/**
 * Everything a page states about itself as plain text: `<meta content>`
 * values, the `<title>`, JSON-LD blocks and the body. Script code and
 * styles are left out, so a word only counts as "on the page" when the page
 * shows or declares it.
 */
export function pageGroundingText(html: string): string {
  const meta = [...html.matchAll(/<meta[^>]+content=["']([^"']*)["']/gi)].map((m) => m[1]);
  const jsonLd = [
    ...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
  ].map((m) => m[1]);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  return decodeHtmlEntities(
    [titleTag, ...meta, ...jsonLd, extractReadableText(html)].join("\n"),
  ).slice(0, MAX_EVIDENCE_CHARACTERS);
}

/**
 * A JobPosting `description` is HTML, sometimes entity-escaped a second time
 * (`&lt;p&gt;…`). Unescape that layer first so the tags are stripped rather
 * than kept as literal text.
 */
function readableDescription(description: string): string {
  const looksEscaped = !/<[a-z!/]/i.test(description) && /&lt;\/?[a-z]/i.test(description);
  const html = looksEscaped ? decodeHtmlEntities(description) : description;
  return normalizeWhitespace(decodeHtmlEntities(extractReadableText(html))).slice(
    0,
    MAX_EXTRACTED_CHARACTERS,
  );
}

/** Below this, "extraction succeeded" is almost certainly an empty shell page.
 *  Also the floor for a candidate's pasted job description (see
 *  app/api/tailor/paste-job/route.ts) — the same "is this actually useful
 *  text" bar applies regardless of how the text arrived. */
export const MIN_USEFUL_CHARACTERS = 120;

/** Guards against a decompression-bomb-shaped page producing megabytes of
 *  text. Applied to pasted text too, for the same reason. */
export const MAX_EXTRACTED_CHARACTERS = 200_000;

/**
 * Strips markup down to readable text. Deliberately regex-based rather than
 * a DOM/HTML-parsing dependency: a job posting page is read once per
 * candidate action, not parsed structurally, so a full parser is more
 * machinery than this one-shot extraction needs.
 */
export function extractReadableText(html: string): string {
  const withoutNoise = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  return normalizeWhitespace(withoutNoise).slice(0, MAX_EXTRACTED_CHARACTERS);
}

function extractTitle(html: string): string | null {
  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (ogTitle) return decodeEntities(ogTitle[1]).trim().slice(0, 300) || null;

  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleTag) return decodeEntities(titleTag[1]).trim().slice(0, 300) || null;

  return null;
}

function extractEmployer(html: string): string | null {
  const ogSite = html.match(
    /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i,
  );
  if (ogSite) return decodeEntities(ogSite[1]).trim().slice(0, 200) || null;

  return null;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}
