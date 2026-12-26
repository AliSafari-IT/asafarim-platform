import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, redirect } = vi.hoisted(() => ({
  db: {
    user: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), update: vi.fn() },
    role: { findUnique: vi.fn() },
    userRole: { findUnique: vi.fn(), upsert: vi.fn(), delete: vi.fn() },
    permission: { count: vi.fn(), findMany: vi.fn() },
    rolePermission: { findMany: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn() },
    auditLog: { create: vi.fn() },
    $transaction: vi.fn(),
  },
  redirect: vi.fn((url: string) => {
    throw new Error(decodeURIComponent(url));
  }),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@asafarim/db", () => ({ prisma: db, Prisma: {} }));
vi.mock("../../../lib/email-change-notice", () => ({ notifyEmailChange: vi.fn() }));
vi.mock("@asafarim/auth", () => ({
  ROLES: { SUPERADMIN: "superadmin", ADMIN: "admin" },
  getSession: vi.fn(),
  hasRole: () => true,
  hasPermission: async () => true,
  keepCurrentSession: vi.fn(),
  isSuperadminEmail: (email: string) => email === "root@example.com",
  slugifyUsername: (name: string) => name,
}));

import { getSession, keepCurrentSession } from "@asafarim/auth";
import { notifyEmailChange } from "../../../lib/email-change-notice";
import { setRolePermissions } from "../roles/actions";
import {
  assignRoleToUser,
  bulkDeactivateUsers,
  removeRoleFromUser,
  setUserActiveState,
  updateUserIdentity,
} from "./actions";

const role = (name: string, ...permissions: string[]) => ({
  id: name,
  name,
  rolePermissions: permissions.map((permission) => ({ permission: { name: permission } })),
});
const superadmin = role("superadmin");
const admin = role("admin", "users.edit");
const keyholder = role("keyholder", "settings.secrets.edit");
const guest = role("guest");

const signInAs = (name: string) =>
  vi.mocked(getSession).mockResolvedValue({ user: { id: "me", isActive: true, roles: [name] } } as never);
const target = (...roles: ReturnType<typeof role>[]) => ({
  id: "them",
  name: "Them",
  username: "them",
  email: "them@example.com",
  isActive: true,
  userRoles: roles.map((r) => ({ role: r })),
});
const newEmail = { userId: "them", name: "Them", username: "them", email: "new@example.com" };

beforeEach(() => {
  vi.resetAllMocks();
  redirect.mockImplementation((url: string) => {
    throw new Error(decodeURIComponent(url));
  });
  signInAs("admin");
  db.user.count.mockResolvedValue(2);
  db.user.update.mockResolvedValue({ sessionVersion: 1 });
  db.rolePermission.findMany.mockResolvedValue(admin.rolePermissions);
  db.permission.count.mockResolvedValue(1);
});

describe("an admin facing an account with more access", () => {
  it.each([["a superadmin", superadmin], ["an account with permissions the admin lacks", keyholder]])(
    "can't change %s",
    async (_label, held) => {
      db.user.findUnique.mockResolvedValue(target(held));
      db.role.findUnique.mockResolvedValue(guest);
      db.userRole.findUnique.mockResolvedValue({ userId: "them", roleId: "guest", role: guest, user: target(held, guest) });

      const refused = { ok: false, error: expect.stringMatching(/more access than yours/) };
      expect(await updateUserIdentity(newEmail)).toEqual(refused);
      expect(await setUserActiveState({ userId: "them", active: false })).toEqual(refused);
      expect(await assignRoleToUser({ userId: "them", roleId: "guest" })).toEqual(refused);
      expect(await removeRoleFromUser({ userId: "them", roleId: "guest" })).toEqual(refused);

      db.user.findMany.mockResolvedValue([target(held)]);
      const form = new FormData();
      form.append("userIds", "them");
      await expect(bulkDeactivateUsers(form)).rejects.toThrow(/refused: them@example.com/);

      expect(db.user.update).not.toHaveBeenCalled();
      expect(db.userRole.upsert).not.toHaveBeenCalled();
      expect(db.userRole.delete).not.toHaveBeenCalled();
    }
  );

  it("can't hand out a role or a permission beyond their own", async () => {
    db.user.findUnique.mockResolvedValue(target(guest));
    db.role.findUnique.mockResolvedValue(keyholder);
    expect(await assignRoleToUser({ userId: "them", roleId: "keyholder" })).toMatchObject({ ok: false });

    db.role.findUnique.mockResolvedValue({ id: "admin", name: "admin", rolePermissions: [] });
    db.permission.findMany.mockResolvedValue([{ id: "p1", name: "settings.secrets.edit" }]);
    expect(await setRolePermissions({ roleId: "admin", permissionIds: ["p1"] })).toMatchObject({
      ok: false,
      error: expect.stringContaining("settings.secrets.edit"),
    });
    expect(db.userRole.upsert).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("can still grant what they hold", async () => {
    db.role.findUnique.mockResolvedValue({ id: "editor", name: "editor", rolePermissions: [] });
    db.permission.findMany.mockResolvedValue([{ id: "p2", name: "users.edit" }]);
    expect(await setRolePermissions({ roleId: "editor", permissionIds: ["p2"] })).toEqual({ ok: true });
  });
});

describe("changing an email address", () => {
  it("makes the new address unconfirmed, ends sessions and tells both addresses", async () => {
    db.user.findUnique.mockResolvedValue(target(guest));
    expect(await updateUserIdentity(newEmail)).toEqual({ ok: true });
    expect(db.user.update.mock.calls[0]![0].data).toMatchObject({
      email: "new@example.com",
      emailVerified: null,
      sessionVersion: { increment: 1 },
    });
    expect(keepCurrentSession).not.toHaveBeenCalled();
    expect(notifyEmailChange).toHaveBeenCalledWith({ from: "them@example.com", to: "new@example.com" });
  });

  it("keeps only the current device signed in when it is the admin's own", async () => {
    db.user.findUnique.mockResolvedValue({ ...target(admin), id: "me" });
    expect(await updateUserIdentity({ ...newEmail, userId: "me" })).toEqual({ ok: true });
    expect(db.user.update.mock.calls[0]![0].data).toMatchObject({ sessionVersion: { increment: 1 } });
    expect(keepCurrentSession).toHaveBeenCalledWith("me", 1);
  });

  it("leaves both alone when only the name changes", async () => {
    db.user.findUnique.mockResolvedValue(target(guest));
    await updateUserIdentity({ ...newEmail, name: "New", email: "them@example.com" });
    expect(db.user.update.mock.calls[0]![0].data).toEqual({
      name: "New",
      username: "them",
      email: "them@example.com",
    });
    expect(notifyEmailChange).not.toHaveBeenCalled();
  });

  it("only lets a superadmin use an address that becomes superadmin", async () => {
    db.user.findUnique.mockResolvedValue(target(guest));
    expect(await updateUserIdentity({ ...newEmail, email: "root@example.com" })).toMatchObject({ ok: false });
    signInAs("superadmin");
    expect(await updateUserIdentity({ ...newEmail, email: "root@example.com" })).toEqual({ ok: true });
  });
});

it("a superadmin can change another superadmin", async () => {
  signInAs("superadmin");
  db.user.findUnique.mockResolvedValue(target(superadmin));
  expect(await updateUserIdentity(newEmail)).toEqual({ ok: true });
  expect(await setUserActiveState({ userId: "them", active: false })).toEqual({ ok: true });
});
