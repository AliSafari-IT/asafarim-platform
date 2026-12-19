/**
 * The notification e-mail to the site owner. Everything a visitor typed is escaped, and
 * the message body goes out as plain text only: the visitor's pasted HTML is shown in the
 * sandboxed viewer in the inbox, never injected into the owner's mail client. Scanned
 * files are attached up to a size budget; every file also gets a sign-in download link.
 */

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

/** A header-safe single line: no CR/LF (header injection), bounded length. */
export const headerLine = (value: string, max = 200): string =>
  value.replace(/[\r\n\u2028\u2029]+/g, " ").slice(0, max);

export interface NotificationFile {
  fileName: string;
  sizeBytes: number;
  /** True when this file travels with the e-mail itself. */
  attached: boolean;
  /** Sign-in download link (owner or admin only), for every file. */
  url?: string;
}

export interface NotificationInput {
  name: string;
  email: string;
  bodyText: string;
  files: NotificationFile[];
}

const sizeLabel = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Only http(s) links ever reach the mail's href. */
const safeUrl = (url?: string): string | undefined =>
  url && /^https?:\/\//i.test(url) ? url : undefined;

export function buildNotification({
  name,
  email,
  bodyText,
  files,
}: NotificationInput) {
  const notAttached = files.filter((f) => !f.attached).length;
  const note = notAttached
    ? `${notAttached === files.length ? "The files are" : "Some files are"} not attached to this e-mail: download them with the links (sign in as an admin).`
    : "";
  const list = files
    .map((f) => {
      const url = safeUrl(f.url);
      const where = f.attached ? "attached" : "not attached";
      return `- ${f.fileName} (${sizeLabel(f.sizeBytes)}, ${where})${url ? `\n  ${url}` : ""}`;
    })
    .join("\n");
  const text =
    `Name: ${name}\nEmail: ${email}\n\n${bodyText}` +
    (files.length
      ? `\n\nAttachments (${files.length}):\n${list}${note ? `\n\n${note}` : ""}`
      : "");
  const html =
    `<p><strong>Name:</strong> ${escapeHtml(name)}</p>` +
    `<p><strong>Email:</strong> ${escapeHtml(email)}</p><hr />` +
    `<div style="white-space:pre-wrap">${escapeHtml(bodyText)}</div>` +
    (files.length
      ? `<hr /><p><strong>Attachments (${files.length}):</strong></p><ul>` +
        files
          .map((f) => {
            const url = safeUrl(f.url);
            const label = escapeHtml(f.fileName);
            const link = url
              ? `<a href="${escapeHtml(url)}">${label}</a>`
              : label;
            return `<li>${link} — ${sizeLabel(f.sizeBytes)}${f.attached ? " (attached)" : " (not attached)"}</li>`;
          })
          .join("") +
        `</ul>` +
        (note ? `<p><em>${escapeHtml(note)}</em></p>` : "")
      : "");
  return { text, html };
}
