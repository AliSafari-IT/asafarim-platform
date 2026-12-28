import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Documents cut off by a restart, and CVs past their date, against a real
 * database. Storage and the scanner are stand-ins. Guarded behind
 * RESUMATCH_TEST_DATABASE_URL like the other integration suites.
 */

const TEST_DB = process.env.RESUMATCH_TEST_DATABASE_URL;
if (TEST_DB) process.env.RESUMATCH_DATABASE_URL = TEST_DB;

const world = vi.hoisted(() => ({
  bytes: null as Uint8Array | null,
  removed: true,
  deletedKeys: [] as string[],
  scans: 0,
  verdict: { outcome: "clean", scannerName: "test" } as Record<string, string>,
  duringScan: async () => {},
  duringRead: async () => {},
  duringStore: async (_key: string) => {},
}));

vi.mock("./storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./storage")>()),
  readDocumentBytes: async () => {
    await world.duringRead();
    return world.bytes ? { bytes: world.bytes, contentType: "text/plain" } : null;
  },
  putDocumentBytes: async (key: string) => world.duringStore(key),
  deleteDocumentBytes: async (key: string) => {
    if (world.removed) world.deletedKeys.push(key);
    return world.removed;
  },
}));
vi.mock("./scanner", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./scanner")>()),
  createScanner: () => ({
    name: "test",
    scan: async () => {
      world.scans += 1;
      await world.duringScan();
      return world.verdict;
    },
  }),
}));

describe.skipIf(!TEST_DB)("interrupted and expired documents", () => {
  let db: import("../db/generated").PrismaClient;
  let service: typeof import("./service");
  let workspaceId: string;
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

  beforeAll(async () => {
    service = await import("./service");
    db = (await import("../db/client")).getJobmatchDb();
    workspaceId = (await db.workspace.create({ data: { platformUserId: `interrupted-${Date.now()}` } })).id;
  });
  beforeEach(() => {
    Object.assign(world, {
      bytes: new TextEncoder().encode("Jordan Example\njordan@example.test\n\nSkills\nTypeScript, PostgreSQL\n".repeat(5)),
      removed: true,
      deletedKeys: [],
      scans: 0,
      verdict: { outcome: "clean", scannerName: "test" },
      duringScan: async () => {},
      duringRead: async () => {},
      duringStore: async () => {},
    });
  });
  afterAll(async () => {
    if (!db || !workspaceId) return;
    await db.auditEvent.deleteMany({ where: { workspaceId } });
    await db.workspace.deleteMany({ where: { id: workspaceId } });
  });

  async function create(data: Partial<import("../db/generated").Prisma.CandidateDocumentUncheckedCreateInput>) {
    const row = await db.candidateDocument.create({
      data: {
        workspaceId,
        storageKey: `interrupted-test/${Math.random()}`,
        originalFilename: "cv.txt",
        contentType: "text/plain",
        byteSize: 10,
        contentHash: "deadbeef",
        uploadedAt: minutesAgo(60),
        ...data,
      },
    });
    return row.id;
  }
  const read = (id: string) => db.candidateDocument.findUnique({ where: { id } });

  it("scans a document again when its scan was cut off", async () => {
    for (const data of [
      { status: "UPLOADED" },
      { status: "SCANNING" },
      { status: "SCANNING", scanStartedAt: minutesAgo(11) },
    ] as const) {
      const id = await create(data);
      expect(await service.rescanDocument(workspaceId, id)).toEqual({ ok: true, status: "CLEAN", reasonCode: null });
      expect((await read(id))?.status).toBe("CLEAN");
    }
    expect(world.scans).toBe(3);
  });

  it("leaves a scan alone that may still be running", async () => {
    const id = await create({ status: "SCANNING", scanStartedAt: minutesAgo(9) });
    const fresh = await create({ status: "UPLOADED", uploadedAt: minutesAgo(1) });
    for (const document of [id, fresh]) {
      expect(await service.rescanDocument(workspaceId, document)).toEqual({ ok: false, reasonCode: "NOT_ELIGIBLE_FOR_RESCAN" });
    }
    expect(world.scans).toBe(0);
  });

  it("lets only one of two retries through", async () => {
    const id = await create({ status: "SCANNING", scanStartedAt: minutesAgo(60) });
    const results = await Promise.all([service.rescanDocument(workspaceId, id), service.rescanDocument(workspaceId, id)]);
    // The loser finds the scan running, or already clean; it never scans.
    expect(world.scans).toBe(1);
    expect(results.some((result) => result.ok)).toBe(true);
  });

  it("continues a cut-off reading without a new scan, and finishes it", async () => {
    const id = await create({ status: "EXTRACTING", extractionAttempts: 1, extractionStartedAt: minutesAgo(11) });
    expect(await service.rescanDocument(workspaceId, id)).toEqual({ ok: true, status: "CLEAN", reasonCode: null });
    expect((await service.extractDocument(workspaceId, id)).ok).toBe(true);
    expect((await read(id))?.status).toBe("EXTRACTED");
    expect(world.scans).toBe(0);
  });

  it("leaves a reading alone that may still be running", async () => {
    const id = await create({ status: "EXTRACTING", extractionAttempts: 1, extractionStartedAt: minutesAgo(9) });
    expect(await service.rescanDocument(workspaceId, id)).toEqual({ ok: false, reasonCode: "NOT_ELIGIBLE_FOR_RESCAN" });
  });

  it("never rescans a flagged file, and keeps other workspaces out", async () => {
    const flagged = await create({ status: "QUARANTINED", reasonCode: "MALWARE_DETECTED", scanStartedAt: minutesAgo(60) });
    expect(await service.rescanDocument(workspaceId, flagged)).toEqual({ ok: false, reasonCode: "NOT_ELIGIBLE_FOR_RESCAN" });
    const other = await create({ status: "SCANNING" });
    expect(await service.rescanDocument("someone-else", other)).toEqual({ ok: false, reasonCode: "NOT_FOUND" });
    expect(world.scans).toBe(0);
  });

  it("does not let a late verdict overwrite a newer scan", async () => {
    const id = await create({ status: "SCANNING" });
    const newer = new Date();
    world.duringScan = async () => {
      await db.candidateDocument.update({ where: { id }, data: { scanStartedAt: new Date(newer.getTime() + 60_000) } });
    };
    expect(await service.rescanDocument(workspaceId, id)).toMatchObject({ ok: true, status: "SCANNING" });
    expect((await read(id))?.status).toBe("SCANNING");
  });

  it("does not scan a slow upload again when a retry already did", async () => {
    world.duringStore = async (storageKey) => {
      const { id } = await db.candidateDocument.update({ where: { storageKey }, data: { uploadedAt: minutesAgo(11) } });
      expect(await service.rescanDocument(workspaceId, id)).toMatchObject({ ok: true, status: "CLEAN" });
    };
    const upload = await service.uploadDocument(workspaceId, world.bytes!, "text/plain", "slow.txt");
    expect(upload).toMatchObject({ ok: true, status: "SCANNING" });
    expect(world.scans).toBe(1);
  });

  it("does not let a late reading replace the profile of a newer one", async () => {
    const id = await create({ status: "CLEAN" });
    const versions = () => db.candidateProfileVersion.count({ where: { documentId: id } });
    let newer: Awaited<ReturnType<typeof service.extractDocument>> | undefined;
    world.duringRead = async () => {
      world.duringRead = async () => {};
      await db.candidateDocument.update({ where: { id }, data: { extractionStartedAt: minutesAgo(11) } });
      newer = await service.extractDocument(workspaceId, id);
    };
    const late = await service.extractDocument(workspaceId, id);
    expect(newer?.ok).toBe(true);
    expect(late).toEqual({ ok: false, reasonCode: "EXTRACTION_IN_PROGRESS", status: "EXTRACTING" });
    expect(await versions()).toBe(1);
    expect((await read(id))?.status).toBe("EXTRACTED");
  });

  it("gives up after the last allowed reading was cut off", async () => {
    const id = await create({ status: "EXTRACTING", extractionAttempts: 3, extractionStartedAt: minutesAgo(11) });
    expect((await service.rescanDocument(workspaceId, id)).ok).toBe(true);
    expect(await service.extractDocument(workspaceId, id)).toEqual({ ok: false, reasonCode: "EXTRACTION_ERROR", status: "FAILED" });
    expect(await read(id)).toMatchObject({ status: "FAILED", extractionAttempts: 3 });
  });

  it("deletes a CV past its date with the file, keeps the profile and newer CVs", async () => {
    const { sweepExpiredDocuments } = await import("./retention");
    const { createVersion } = await import("../profile/versions");
    const expired = await create({ status: "EXTRACTED", retainUntil: minutesAgo(1) });
    const kept = await create({ status: "EXTRACTED", retainUntil: new Date(Date.now() + 60_000) });
    const version = await createVersion({
      workspaceId,
      content: { headline: "Engineer" },
      origin: "EXTRACTED",
      extractorName: "test",
      extractorVersion: "1",
      documentId: expired,
    });
    const key = (await read(expired))!.storageKey;

    // Storage could not confirm the delete: the row stays, for the next time.
    world.removed = false;
    await sweepExpiredDocuments();
    expect(await read(expired)).not.toBeNull();

    world.removed = true;
    await sweepExpiredDocuments();
    expect(await read(expired)).toBeNull();
    expect(world.deletedKeys).toContain(key);
    expect(await read(kept)).not.toBeNull();
    expect((await db.candidateProfileVersion.findUniqueOrThrow({ where: { id: version.id } })).documentId).toBeNull();
  });
});
