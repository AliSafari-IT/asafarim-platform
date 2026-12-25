/** The signed-out pages. Every other page belongs to a student, parent, tutor or admin, and its address can hold ids. */
const COUNTED = ["/privacy", "/cookies", "/terms", "/help", "/docs", "/about-this-project"];

/** Whether statistics may count this page. The privacy notice (content/gdpr.ts) promises this list, so keep them equal. */
export function isCountedPage(pathname: string): boolean {
  return pathname === "/" || COUNTED.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}
