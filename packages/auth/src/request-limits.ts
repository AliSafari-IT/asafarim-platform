/**
 * Limits on what someone without an account can ask Hub to do: create
 * accounts and send login codes.
 *
 * Counted in the shared AuditLog table, like failed sign-ins. A request is
 * recorded before it is counted, so parallel requests see each other, and the
 * row is removed again when the request is refused. Rows only serve the
 * count: they are deleted after a day.
 */
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { isIPv6 } from "node:net";
import { prisma } from "@asafarim/db";
import { getClientIpFromHeaders } from "./device-context";

export type LimitedAction = "register_requested" | "login_code_requested";
const ACTIONS: LimitedAction[] = ["register_requested", "login_code_requested"];
const KEEP_MS = 24 * 60 * 60 * 1000;

/** One visitor usually has a whole IPv6 /64, so its addresses count together. */
export function visitorAddress(ip: string): string {
  if (!isIPv6(ip) || ip.includes(".")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const rest = tail ? tail.split(":") : [];
    groups.push(...Array<string>(8 - groups.length - rest.length).fill("0"), ...rest);
  }
  return `${groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16)).join(":")}::/64`;
}

async function currentVisitor(): Promise<string | null> {
  try {
    const ip = getClientIpFromHeaders(await headers());
    return ip ? visitorAddress(ip) : null;
  } catch {
    return null; // outside a request
  }
}

export interface RequestLimit {
  max: number;
  windowMs: number;
}

/**
 * Whether this request is within all limits given. `perEmail` counts every
 * request for the address, registered or not, so being refused says nothing
 * about whether it has an account.
 */
export async function admitRequest(input: {
  action: LimitedAction;
  email: string;
  perVisitor: RequestLimit;
  perEmail?: RequestLimit;
  overall?: RequestLimit;
}): Promise<boolean> {
  const { action, perVisitor, perEmail, overall } = input;
  const visitor = await currentVisitor();
  const emailKey = createHash("sha256").update(input.email).digest("hex").slice(0, 32);

  await prisma.auditLog.deleteMany({
    where: { action: { in: ACTIONS }, createdAt: { lt: new Date(Date.now() - KEEP_MS) } },
  });
  const { id } = await prisma.auditLog.create({
    data: { action, entity: "auth", entityId: emailKey, ipAddress: visitor },
    select: { id: true },
  });

  const within = async (limit: RequestLimit | undefined, where: { ipAddress?: string; entityId?: string }) =>
    !limit ||
    (await prisma.auditLog.count({
      where: { action, createdAt: { gte: new Date(Date.now() - limit.windowMs) }, ...where },
    })) <= limit.max;

  const results = await Promise.all([
    visitor ? within(perVisitor, { ipAddress: visitor }) : true,
    within(perEmail, { entityId: emailKey }),
    within(overall, {}),
  ]);
  const admitted = results.every(Boolean);
  if (!admitted) await prisma.auditLog.deleteMany({ where: { id } });
  return admitted;
}
