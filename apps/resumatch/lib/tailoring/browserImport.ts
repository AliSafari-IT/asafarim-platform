/**
 * "Send this job to ResuMatch" from the candidate's own browser.
 *
 * Some job boards (jobat.be is the known case) answer any server-side
 * request with 403/429, so `/api/tailor/fetch-job` reports BOT_BLOCKED.
 * ResuMatch deliberately does not disguise its server as a browser to get
 * past that wall. Instead, the candidate — who can already see the page —
 * sends it to us themselves with a bookmarklet:
 *
 * 1. On the job page, the bookmarklet opens `/tailor/import` in a new tab.
 * 2. That tab says "ready" to its opener.
 * 3. The bookmarklet answers with the page's URL, title and HTML, sent only
 *    to the ResuMatch origin.
 * 4. The import page checks the message (see `readPageMessage`) and posts it
 *    to `/api/tailor/import-page`, which reads it with the same
 *    `readJobPage` the server fetch uses.
 *
 * No server-side request is made for an imported page, so this path adds no
 * SSRF surface. Client-safe: no server-only imports.
 */

export const READY_MESSAGE = "resumatch:import-ready";
export const PAGE_MESSAGE = "resumatch:import-page";
export const IMPORT_PATH = "/tailor/import";
/** Same cap as the server fetch's MAX_RESPONSE_BYTES. */
export const MAX_IMPORTED_HTML_CHARACTERS = 4 * 1024 * 1024;

export interface ImportedPage {
  url: string;
  title: string;
  html: string;
}

/**
 * The bookmarklet's `javascript:` URL for a ResuMatch origin. Kept small and
 * dependency-free: it runs inside the job board's page.
 */
export function buildBookmarklet(origin: string): string {
  const o = JSON.stringify(origin);
  const body = [
    `var o=${o};`,
    `var w=window.open(o+${JSON.stringify(IMPORT_PATH)},"_blank");`,
    `if(!w)return;`,
    `var h=function(e){`,
    `if(e.origin!==o||e.source!==w||!e.data||e.data.type!==${JSON.stringify(READY_MESSAGE)})return;`,
    `window.removeEventListener("message",h);`,
    `w.postMessage({type:${JSON.stringify(PAGE_MESSAGE)},url:location.href,title:document.title,html:document.documentElement.outerHTML},o);`,
    `};`,
    `window.addEventListener("message",h);`,
  ].join("");
  return `javascript:(function(){${body}})();`;
}

/**
 * Validates a message the import page received. Returns the page, or null
 * when the message is not one we accept:
 *
 * - it must be the page message, with string fields and a bounded HTML size;
 * - the URL it claims must be public HTTPS-shaped and on the very origin the
 *   browser says sent it, so one site cannot submit a page as another's.
 */
export function readPageMessage(data: unknown, senderOrigin: string): ImportedPage | null {
  if (!data || typeof data !== "object") return null;
  const { type, url, title, html } = data as Record<string, unknown>;
  if (type !== PAGE_MESSAGE) return null;
  if (typeof url !== "string" || typeof html !== "string") return null;
  if (html.length === 0 || html.length > MAX_IMPORTED_HTML_CHARACTERS) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.origin !== senderOrigin) return null;
  return { url: parsed.toString(), title: typeof title === "string" ? title.slice(0, 300) : "", html };
}
