import type { Session } from "next-auth";
import { ROLES } from "@asafarim/auth";
import { prisma } from "@asafarim/db";

/**
 * Nobody may use the console to reach beyond their own authority: not by
 * changing an account that holds more than they do, and not by handing out
 * a permission they don't have. Superadmin holds everything, so none of
 * these limits apply to it.
 */

/** Permissions a non-superadmin actor holds, or "all" for a superadmin. */
export type Authority = "all" | ReadonlySet<string>;

export async function loadAuthority(session: Session): Promise<Authority> {
  if (session.user.roles.includes(ROLES.SUPERADMIN)) return "all";
  const grants = await prisma.rolePermission.findMany({
    where: { role: { userRoles: { some: { userId: session.user.id } } } },
    select: { permission: { select: { name: true } } },
  });
  return new Set(grants.map((grant) => grant.permission.name));
}

/** Prisma `select` for a role, as `exceedsAuthority` needs it. */
export const ROLE_REACH_SELECT = {
  name: true,
  rolePermissions: { select: { permission: { select: { name: true } } } },
} as const;

export interface RoleReach {
  name: string;
  rolePermissions: { permission: { name: string } }[];
}

/** Permissions in `names` that the actor doesn't hold. */
export function missingPermissions(authority: Authority, names: Iterable<string>): string[] {
  if (authority === "all") return [];
  return [...new Set(names)].filter((name) => !authority.has(name));
}

/** Whether the roles together allow anything the actor may not do. */
export function exceedsAuthority(authority: Authority, roles: readonly RoleReach[]): boolean {
  if (authority === "all") return false;
  return roles.some(
    (role) =>
      role.name === ROLES.SUPERADMIN ||
      missingPermissions(authority, role.rolePermissions.map((rp) => rp.permission.name)).length > 0
  );
}

export const TARGET_EXCEEDS_ACTOR =
  "This account has more access than yours. Only a superadmin can change it.";
