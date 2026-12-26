import type { Pool } from "pg";

export interface PlatformPerson {
  id: string;
  email: string | null;
  verified: boolean;
  active: boolean;
}
export type MoveResult = Record<"moved" | "notOnPlatform" | "addressNotVerified" | "addressTwice" | "alreadyHasData", string[]>;
export function idsToMove(pool: Pool): Promise<string[]>;
export function moveAccounts(pool: Pool, people: PlatformPerson[], options?: { apply?: boolean }): Promise<MoveResult>;
