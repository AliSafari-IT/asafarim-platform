import { beforeEach, describe, expect, it, vi } from "vitest";

const { store, db, renew, sendMail } = vi.hoisted(() => {
  const store = {
    step: null as null | { userId: string; secret: string; confirmedAt: Date | null; lastPeriod: number },
    codes: [] as { userId: string; codeHash: string; usedAt: Date | null }[],
    attempts: 0,
    roles: ["superadmin"],
    version: 0,
  };
  type Where = { confirmedAt?: null; secret?: string; lastPeriod?: { lt: number }; codeHash?: string };
  const db = {
    user: {
      findUnique: async () => ({
        email: "a@example.com",
        secondStep: store.step,
        userRoles: store.roles.map((name) => ({ role: { name } })),
      }),
      update: async () => ({ sessionVersion: ++store.version }),
    },
    userRole: { findMany: async () => store.roles.map((name) => ({ role: { name } })) },
    userSecondStep: {
      findUnique: async () => store.step && { ...store.step },
      create: async ({ data }: { data: { userId: string; secret: string } }) => {
        store.step = { confirmedAt: null, lastPeriod: 0, ...data };
      },
      updateMany: async ({ where, data }: { where: Where; data: object }) => {
        const { step } = store;
        const matches =
          step &&
          (where.confirmedAt === undefined || step.confirmedAt === null) &&
          (where.secret === undefined || step.secret === where.secret) &&
          (where.lastPeriod === undefined || step.lastPeriod < where.lastPeriod.lt);
        if (matches) Object.assign(step, data);
        return { count: matches ? 1 : 0 };
      },
      deleteMany: async () => { store.step = null; },
    },
    userRecoveryCode: {
      deleteMany: async () => { store.codes = []; },
      createMany: async ({ data }: { data: { userId: string; codeHash: string }[] }) => {
        store.codes.push(...data.map((row) => ({ ...row, usedAt: null })));
      },
      updateMany: async ({ where, data }: { where: Where; data: object }) => {
        const found = store.codes.filter((row) => row.codeHash === where.codeHash && !row.usedAt);
        found.forEach((row) => Object.assign(row, data));
        return { count: found.length };
      },
      count: async () => store.codes.filter((row) => !row.usedAt).length,
    },
    auditLog: {
      create: async ({ data }: { data: { action: string } }) => {
        if (data.action === "second_step_attempt") store.attempts++;
        return { id: "row" };
      },
      count: async () => store.attempts,
      deleteMany: async () => { store.attempts--; },
    },
    $transaction: async (steps: Promise<unknown>[]) => Promise.all(steps),
  };
  return { store, db, renew: vi.fn(async () => true), sendMail: vi.fn() };
});

vi.mock("@asafarim/db", () => ({
  prisma: db,
  encryptSecret: (value: string) => `sealed:${value}`,
  decryptSecret: (value: string) => value.slice("sealed:".length),
}));
vi.mock("./session-version", () => ({ renewCurrentSession: renew }));
vi.mock("./mailer", () => ({
  createTransport: async () => ({ transporter: { sendMail }, from: "no-reply@example.com" }),
}));

import { confirmSecondStep, passSecondStep, removeSecondStep, renewRecoveryCodes, startSecondStep } from "./second-step";
import { currentPeriod, totpCode } from "./totp";

const code = (periodsAhead = 0) =>
  totpCode(Buffer.from(store.step!.secret.slice("sealed:".length), "base64"), currentPeriod() + periodsAhead);
const wrongCode = () => String((Number(code()) + 1) % 1_000_000).padStart(6, "0");

async function turnOn(): Promise<string[]> {
  await startSecondStep("u1");
  const result = await confirmSecondStep("u1", code());
  if (!result.ok) throw new Error(result.error);
  vi.clearAllMocks();
  return result.recoveryCodes;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-01T12:00:10Z") });
  vi.clearAllMocks();
  renew.mockResolvedValue(true);
  Object.assign(store, { step: null, codes: [], attempts: 0, roles: ["superadmin"], version: 0 });
});

describe("setting it up", () => {
  it("is for admins only", async () => {
    store.roles = ["standard_user"];
    expect(await startSecondStep("u1")).toMatchObject({ ok: false, status: 403 });
    expect(store.step).toBeNull();
  });

  it("switches on only with a correct code, and signs out the other devices", async () => {
    await startSecondStep("u1");
    expect(await confirmSecondStep("u1", wrongCode())).toMatchObject({ ok: false, status: 400 });
    expect(store.step!.confirmedAt).toBeNull();
    expect(await passSecondStep("u1", code())).toMatchObject({ ok: false, status: 409 });

    const spaced = `${code().slice(0, 3)} ${code().slice(3)}`;
    const result = await confirmSecondStep("u1", spaced);
    expect(result).toMatchObject({ ok: true });
    expect(new Set((result as { recoveryCodes: string[] }).recoveryCodes).size).toBe(10);
    expect(renew).toHaveBeenCalledWith("u1", { sessionVersion: 1, secondStepAt: expect.any(Number) });
    expect(sendMail.mock.calls[0]![0].to).toBe("a@example.com");
  });

  it("can't be replaced once it is on", async () => {
    await turnOn();
    const before = store.step!.secret;
    expect(await startSecondStep("u1")).toMatchObject({ ok: false, status: 409 });
    expect(await confirmSecondStep("u1", code(1))).toMatchObject({ ok: false, status: 409 });
    expect(store.step!.secret).toBe(before);
  });
});

describe("entering a code", () => {
  it("gives the session its roles, and accepts each code once", async () => {
    await turnOn();
    expect(await passSecondStep("u1", code())).toMatchObject({ ok: false, status: 400 }); // used to turn it on
    expect(await passSecondStep("u1", code(1))).toEqual({ ok: true });
    expect(renew).toHaveBeenCalledWith("u1", {
      secondStepAt: expect.any(Number),
      roles: ["superadmin"],
      secondStepPending: false,
    });
    expect(await passSecondStep("u1", code(1))).toMatchObject({ ok: false, status: 400 });
  });

  it("takes a recovery code once, however it is typed, and tells the owner", async () => {
    const [first] = await turnOn();
    expect(await passSecondStep("u1", ` ${first!.toLowerCase().replaceAll("-", " ")} `)).toEqual({ ok: true });
    expect(sendMail.mock.calls[0]![0].text).toContain("9 left");
    expect(await passSecondStep("u1", first!)).toMatchObject({ ok: false, status: 400 });
  });

  it("stops after ten wrong codes, even for a right one", async () => {
    await turnOn();
    for (let i = 0; i < 10; i++) {
      expect(await passSecondStep("u1", wrongCode())).toMatchObject({ status: 400 });
    }
    expect(await passSecondStep("u1", code(1))).toMatchObject({ ok: false, status: 429 });
    expect(renew).not.toHaveBeenCalled();
  });
});

describe("changing it", () => {
  it("replaces the recovery codes only with a code", async () => {
    const [old] = await turnOn();
    expect(await renewRecoveryCodes("u1", wrongCode())).toMatchObject({ ok: false });
    expect(await renewRecoveryCodes("u1", code(1))).toMatchObject({ ok: true });
    expect(await passSecondStep("u1", old!)).toMatchObject({ ok: false, status: 400 });
  });

  it("turns off only with a code", async () => {
    await turnOn();
    expect(await removeSecondStep("u1", wrongCode())).toMatchObject({ ok: false });
    expect(store.step).not.toBeNull();
    expect(await removeSecondStep("u1", code(1))).toEqual({ ok: true });
    expect(store.step).toBeNull();
    expect(store.codes).toEqual([]);
  });
});
