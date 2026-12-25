import type { Session } from "next-auth";

/** System role names seeded by packages/db (prisma/seed.ts). */
export const ROLES = {
  SUPERADMIN: "superadmin",
  ADMIN: "admin",
  STANDARD_USER: "standard_user",
  /** May run Testora tests and file issues from results. */
  TESTER: "tester",
  GUEST: "guest",
} as const;

export type RoleName = (typeof ROLES)[keyof typeof ROLES];

/**
 * Check whether the session user has at least one of the given roles.
 * Superadmin always passes.
 */
export function hasRole(
  session: Session | null,
  role: string | string[]
): boolean {
  return rolesInclude(session?.user?.roles ?? [], role);
}

/** `hasRole` for a bare list of role names. Superadmin always passes. */
export function rolesInclude(
  userRoles: readonly string[],
  role: string | string[]
): boolean {
  if (userRoles.includes(ROLES.SUPERADMIN)) return true;

  const wanted = Array.isArray(role) ? role : [role];
  return userRoles.some((r) => wanted.includes(r));
}

export function isAdmin(session: Session | null): boolean {
  return hasRole(session, ROLES.ADMIN);
}
