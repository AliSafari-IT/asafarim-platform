/**
 * Local vs web targets — the line the destructive-fixture guard and the
 * sign-up gate draw (#701). Pure, so it can be unit-tested.
 */

/** A web (non-local) URL — anything that isn't clearly localhost. Missing or unparseable → web, the safer default. */
export function isWebTarget(url: string | undefined | null): boolean {
  if (!url) return true;
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
    const local =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".localhost");
    return !local;
  } catch {
    return true;
  }
}

/**
 * Whether a run unit would touch a web deployment: its (retargeted) page
 * origin, or the run's API base when one is set.
 */
export function unitTargetsWeb(unit: { fixture: { baseUrl?: string } }, apiUrl?: string): boolean {
  return isWebTarget(unit.fixture.baseUrl) || (apiUrl !== undefined && isWebTarget(apiUrl));
}

/**
 * Whether the destructive-fixture guard (#701) keeps this unit out of the run:
 * it changes data (`metadata.destructive`), it would touch a web deployment,
 * and the run's stored target does not allow data-changing fixtures (only an
 * isolated test environment does — never production).
 */
export function mutationBlocked(
  unit: { fixture: { baseUrl?: string; metadata?: Record<string, unknown> } },
  apiUrl: string | undefined,
  targetAllowsMutations: boolean,
): boolean {
  if (unit.fixture.metadata?.destructive !== true) return false;
  if (!unitTargetsWeb(unit, apiUrl)) return false;
  return !targetAllowsMutations;
}
