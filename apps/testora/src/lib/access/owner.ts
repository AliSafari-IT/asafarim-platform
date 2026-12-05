/**
 * Read-time owner resolution (P3b § 7): the ids a viewer's rows may carry. No row is ever rewritten; a run started
 * under a Hub-era platform id belongs to the person who linked that id, for as long as the link is active.
 */
import "server-only";
import { pool } from "@/db/client";
import { resolveAuthMode } from "@/lib/auth/mode";
import { ownerIdsFor } from "./links";

const authMode = resolveAuthMode(process.env);

/**
 * `oidc`: `[sub]` plus the active linked legacy id (read per request, so unlinking is immediate). `platform` (local
 * development): the platform id alone, as before. Empty when signed out. Never sent to the browser.
 */
export async function viewerOwnerIds(userId: string | null | undefined): Promise<string[]> {
  if (!userId) return [];
  // app-auth accounts start fresh (design § 1): their own id only, no legacy links.
  if (authMode.kind === "app-auth") return [userId];
  if (authMode.kind !== "oidc") return [userId];
  return ownerIdsFor(pool, { iss: authMode.issuer, sub: userId });
}
