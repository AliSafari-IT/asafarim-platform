import { auth } from "@asafarim/auth";
import { prisma } from "@asafarim/db";
import { NextResponse } from "next/server";

export type AuthedUser = {
  email: string;
  id: string;
  roles: string[];
};

// ─── Permission Cache ────────────────────────────────────────────
// Saves a query per request, by set of roles. Kept for a minute at most, so
// a permission taken from a role stops working soon after.
const PERMISSION_TTL_MS = 60_000;
const permissionCache = new Map<string, { permissions: string[]; expiresAt: number }>();

/**
 * The permissions of the roles this session has. Those are read live by
 * `auth()`, and leave out admin roles still waiting for the second sign-in
 * step. Superadmin bypasses this entirely.
 */
export async function getUserPermissions(roles: readonly string[]): Promise<string[]> {
  if (roles.includes("superadmin")) return ["*"];
  if (roles.length === 0) return [];

  const key = [...roles].sort().join("\n");
  const cached = permissionCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.permissions;

  const granted = await prisma.rolePermission.findMany({
    where: { role: { name: { in: [...roles] } } },
    select: { permission: { select: { name: true } } },
    distinct: ["permissionId"],
  });
  const permissions = granted.map((row) => row.permission.name);
  permissionCache.set(key, { permissions, expiresAt: Date.now() + PERMISSION_TTL_MS });
  return permissions;
}

/**
 * Check if a user has a specific Vionto permission.
 * Superadmin (*) always passes.
 */
export function hasPermission(permissions: string[], permission: string): boolean {
  if (permissions.includes("*")) return true;
  return permissions.includes(permission);
}

/**
 * Server-side guard: require auth + specific Vionto permission.
 * Returns the user if authorized, throws otherwise.
 */
export async function requireViontoPermission(permission: string): Promise<AuthedUser> {
  const user = await getAuthedUser();
  if (!user) throw new Error("Unauthorized");

  const permissions = await getUserPermissions(user.roles);
  if (!hasPermission(permissions, permission)) {
    throw new Error(`Forbidden: missing permission '${permission}'`);
  }

  return user;
}

export async function getAuthedUser(): Promise<AuthedUser | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const email = session.user.email ?? "";

  try {
    const existingById = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
    if (existingById) {
      return {
        id: existingById.id,
        email: existingById.email,
        roles: session.user.roles ?? [],
      };
    }

    if (email) {
      const existingByEmail = await prisma.user.findUnique({
        where: { email },
        select: { id: true, email: true },
      });
      if (existingByEmail) {
        return {
          id: existingByEmail.id,
          email: existingByEmail.email,
          roles: session.user.roles ?? [],
        };
      }

      const created = await prisma.user.create({
        data: {
          id: userId,
          email,
          name: session.user.name ?? null,
          image: session.user.image ?? null,
          emailVerified: session.user.emailVerified ? new Date(session.user.emailVerified) : null,
        },
        select: { id: true, email: true },
      });
      return {
        id: created.id,
        email: created.email,
        roles: session.user.roles ?? [],
      };
    }
  } catch (error) {
    console.error("[vionto][auth] failed to resolve database user", error);
  }

  return {
    id: userId,
    email,
    roles: session.user.roles ?? [],
  };
}

export async function requireAuth(): Promise<AuthedUser> {
  const user = await getAuthedUser();
  if (!user) throw new Error("Unauthorized");
  return user;
}

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export function forbidden(message = "Forbidden"): NextResponse {
  return NextResponse.json({ error: message }, { status: 403 });
}

export function notFound(): NextResponse {
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

export function badRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 });
}

export function serverError(scope: string, error: unknown): NextResponse {
  console.error(`[vionto][${scope}]`, error);
  const isDev = process.env.NODE_ENV !== "production";
  return NextResponse.json(
    {
      error: "Internal server error",
      ...(isDev
        ? { scope, message: error instanceof Error ? error.message : String(error) }
        : {}),
    },
    { status: 500 },
  );
}
