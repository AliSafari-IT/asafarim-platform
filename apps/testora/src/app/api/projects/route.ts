import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { isAdmin } from "@asafarim/auth";
import { auth } from "@/lib/auth";
import { db } from "@/db/client";
import { isUniqueViolation } from "@/db/pg-error";
import { projects, functionalRequirements } from "@/db/schema";
import {
  isViewerAuthenticated,
  listProjectsForViewer,
  type ProjectRow,
} from "@/lib/app-access";
import { encryptToken } from "@/lib/github";
import { isPlatformGithubConfigured } from "@/lib/github";
import { checkStoredUrls } from "@/lib/run-target";
import { builtInUrlChangeError, newVerificationToken } from "@/lib/ownership";

const visibility = z.enum(["public", "private"]);
const optionalUrl = z.string().trim().url("Must be an absolute URL").or(z.literal(""));

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "app"
  );
}

function sanitize(row: ProjectRow) {
  // Never leak the key hash or the encrypted GitHub token to the client — only
  // the repo string and a boolean for whether a token is configured.
  return {
    id: row.id,
    name: row.name,
    baseUrl: row.baseUrl,
    apiUrl: row.apiUrl,
    visibility: row.visibility,
    productName: row.productName,
    companyName: row.companyName,
    githubRepo: row.githubRepo,
    githubConfigured: Boolean(row.githubTokenEnc) || isPlatformGithubConfigured(),
    seeded: row.seeded,
    autoQuarantineFlaky: row.autoQuarantineFlaky,
    verified: row.seeded || row.verifiedAt !== null,
    verificationToken: row.seeded ? null : row.verificationToken,
  };
}

// List all apps as client-safe views (locked apps expose only id/name/visibility).
export async function GET() {
  return NextResponse.json(await listProjectsForViewer());
}

const createSchema = z
  .object({
    id: z.string().trim().optional(),
    name: z.string().trim().min(1, "Name is required"),
    baseUrl: optionalUrl.default(""),
    apiUrl: optionalUrl.default(""),
    visibility: visibility.default("public"),
    productName: z.string().trim().optional(),
    companyName: z.string().trim().optional(),
    githubRepo: z.string().trim().optional(),
    githubToken: z.string().trim().optional(),
    autoQuarantineFlaky: z.boolean().optional(),
  });

export async function POST(request: Request) {
  const parsed = createSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const data = parsed.data;
  // An app's URLs become run targets — hold them to the network policy.
  const blocked = await checkStoredUrls([data.baseUrl, data.apiUrl]);
  if (blocked) return NextResponse.json(blocked.body, { status: blocked.status });
  const id = slugify(data.id || data.name);
  const session = await auth();
  try {
    const [created] = await db
      .insert(projects)
      .values({
        id,
        name: data.name,
        baseUrl: data.baseUrl,
        apiUrl: data.apiUrl,
        // Private now means "requires a signed-in platform user" (SSO); there
        // is no per-app key, so keyHash is always null.
        visibility: data.visibility,
        keyHash: null,
        productName: data.productName || null,
        companyName: data.companyName || null,
        githubRepo: data.githubRepo || null,
        githubTokenEnc: data.githubToken ? encryptToken(data.githubToken) : null,
        seeded: false,
        // Unverified until the operator publishes this token (#703).
        verifiedAt: null,
        verificationToken: newVerificationToken(),
        autoQuarantineFlaky: data.autoQuarantineFlaky ?? false,
        // Provenance only (see schema.ts) — null when created anonymously.
        createdByUserId: session?.user?.id ?? null,
      })
      .returning();
    return NextResponse.json({ project: sanitize(created as ProjectRow) }, { status: 201 });
  } catch (error) {
    const conflict = isUniqueViolation(error);
    return NextResponse.json(
      { error: conflict ? `An app with id "${id}" already exists.` : "Failed to create app" },
      { status: conflict ? 409 : 500 },
    );
  }
}

const updateSchema = z.object({
  name: z.string().trim().min(1).optional(),
  baseUrl: optionalUrl.optional(),
  apiUrl: optionalUrl.optional(),
  visibility: visibility.optional(),
  productName: z.string().trim().optional(),
  companyName: z.string().trim().optional(),
  githubRepo: z.string().trim().optional(),
  // Omit to keep the current token; "" to clear it; any value to replace it.
  githubToken: z.string().trim().optional(),
  autoQuarantineFlaky: z.boolean().optional(),
});

export async function PATCH(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing app id" }, { status: 400 });

  const row = (await db.query.projects.findFirst({ where: eq(projects.id, id) })) as
    | ProjectRow
    | undefined;
  if (!row) return NextResponse.json({ error: "App not found" }, { status: 404 });

  // Editing a private app requires a signed-in platform user (SSO).
  if (row.visibility === "private" && !(await isViewerAuthenticated())) {
    return NextResponse.json({ error: "Sign in to edit this private app" }, { status: 403 });
  }

  const parsed = updateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const data = parsed.data;
  const blocked = await checkStoredUrls([data.baseUrl, data.apiUrl]);
  if (blocked) return NextResponse.json(blocked.body, { status: blocked.status });
  // A built-in app's ownership exemption covers its own domain only (#703).
  const moveError =
    row.seeded && data.baseUrl !== undefined ? builtInUrlChangeError(row.id, data.baseUrl) : null;
  if (moveError) return NextResponse.json({ error: moveError }, { status: 400 });
  const nextVisibility = data.visibility ?? row.visibility;

  // GitHub token: omitted → keep; "" → clear; any value → (re)encrypt.
  const githubTokenEnc =
    data.githubToken === undefined
      ? row.githubTokenEnc
      : data.githubToken
        ? encryptToken(data.githubToken)
        : null;

  const [updated] = await db
    .update(projects)
    .set({
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.baseUrl !== undefined ? { baseUrl: data.baseUrl } : {}),
      // A different site needs its own proof of ownership (#703).
      ...(data.baseUrl !== undefined && data.baseUrl !== row.baseUrl && !row.seeded
        ? { verifiedAt: null }
        : {}),
      ...(data.apiUrl !== undefined ? { apiUrl: data.apiUrl } : {}),
      ...(data.productName !== undefined ? { productName: data.productName || null } : {}),
      ...(data.companyName !== undefined ? { companyName: data.companyName || null } : {}),
      ...(data.githubRepo !== undefined ? { githubRepo: data.githubRepo || null } : {}),
      githubTokenEnc,
      ...(data.autoQuarantineFlaky !== undefined
        ? { autoQuarantineFlaky: data.autoQuarantineFlaky }
        : {}),
      visibility: nextVisibility,
      // No per-app key any more; keep the column null.
      keyHash: null,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, id))
    .returning();

  return NextResponse.json({ project: sanitize(updated as ProjectRow) });
}

// Delete an app and its catalog. User-created apps can be removed by anyone
// with access to them. Built-in (seeded) apps are normally protected — they'd
// just reappear on the next re-seed — but a platform admin/superadmin can
// still remove one (e.g. to retire it); it stays gone until "Update tests"
// (re-seed) is run again.
export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing app id" }, { status: 400 });

  const row = (await db.query.projects.findFirst({ where: eq(projects.id, id) })) as
    | ProjectRow
    | undefined;
  if (!row) return NextResponse.json({ error: "App not found" }, { status: 404 });
  if (row.seeded && !isAdmin(await auth())) {
    return NextResponse.json(
      { error: "Only an admin can delete a built-in app" },
      { status: 403 },
    );
  }
  if (row.visibility === "private" && !(await isViewerAuthenticated())) {
    return NextResponse.json({ error: "Sign in to delete this private app" }, { status: 403 });
  }

  // Remove the app's catalog first (FKs cascade suites→fixtures→cases→results).
  await db.delete(functionalRequirements).where(eq(functionalRequirements.projectId, id));
  await db.delete(projects).where(eq(projects.id, id));
  return NextResponse.json({ ok: true });
}
