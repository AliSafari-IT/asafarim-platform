/** Who may use EduMatch: an administrator approves each account (see lib/roles.ts). */

import { prisma } from "@asafarim/db";
import { EDU_APPROVED_ROLE } from "../roles";
import { recordEduAuditEvent } from "./audit";

/** Returns false when there is no such user. */
export async function setEduAccess(input: {
  userId: string;
  approved: boolean;
  adminId: string;
}): Promise<boolean> {
  const { userId, approved, adminId } = input;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  if (!user) return false;

  // Created on first use, so no seed or migration has to run before a deploy.
  const role = await prisma.role.upsert({
    where: { name: EDU_APPROVED_ROLE },
    update: {},
    create: {
      name: EDU_APPROVED_ROLE,
      displayName: "EduMatch Approved",
      description:
        "May use the EduMatch app. Given by an EduMatch administrator; has no platform permissions.",
    },
    select: { id: true },
  });

  if (approved) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId, roleId: role.id } },
      update: {},
      create: { userId, roleId: role.id, assignedBy: adminId },
    });
  } else {
    await prisma.userRole.deleteMany({ where: { userId, roleId: role.id } });
  }

  await recordEduAuditEvent({
    actorId: adminId,
    actorRole: "ADMIN",
    action: approved ? "ACCESS_APPROVED" : "ACCESS_REMOVED",
    entity: "User",
    entityId: userId,
    nextState: approved ? "APPROVED" : "NOT_APPROVED",
  });
  return true;
}
