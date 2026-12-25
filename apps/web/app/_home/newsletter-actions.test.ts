import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = {
  id: string;
  email: string;
  unsubscribedAt: Date | null;
  incentiveSentAt: Date | null;
  confirmedAt: Date | null;
  confirmTokenHash: string | null;
  confirmSentAt: Date | null;
  confirmExpiresAt: Date | null;
};

const h = vi.hoisted(() => ({
  rows: [] as Row[],
  sendMail: vi.fn(),
  ip: "203.0.113.1",
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": h.ip }),
}));
vi.mock("@asafarim/auth/mailer", () => ({
  createTransport: async () => ({
    transporter: { sendMail: h.sendMail },
    from: "from@example.com",
    bcc: "bcc@example.com",
  }),
}));
vi.mock("./newsletter-incentive", async (original) => ({
  ...(await original<typeof import("./newsletter-incentive")>()),
  resolveNewsletterIncentivePath: async () => "/guide.pdf",
}));
vi.mock("@asafarim/db", () => {
  const matches = (row: Row, where: Record<string, unknown>): boolean =>
    Object.entries(where).every(([key, want]) => {
      if (key === "OR")
        return (want as Record<string, unknown>[]).some((w) => matches(row, w));
      const have = row[key as keyof Row];
      if (want && typeof want === "object" && "lte" in want)
        return have !== null && have <= (want as { lte: Date }).lte;
      return have === want;
    });
  const find = (where: Record<string, unknown>) =>
    h.rows.find((r) => matches(r, where));
  return {
    prisma: {
      newsletterSubscriber: {
        findUnique: async ({ where }: { where: Record<string, unknown> }) => {
          const row = find(where);
          return row ? { ...row } : null;
        },
        upsert: async ({ where, create }: { where: { email: string }; create: Partial<Row> }) => {
          let row = find(where);
          if (!row) {
            row = {
              id: `id-${h.rows.length}`,
              email: where.email,
              unsubscribedAt: null,
              incentiveSentAt: null,
              confirmedAt: null,
              confirmTokenHash: null,
              confirmSentAt: null,
              confirmExpiresAt: null,
              ...create,
            };
            h.rows.push(row);
          }
          return { ...row };
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) =>
          Object.assign(find(where)!, data),
        updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<Row> }) => {
          const hit = h.rows.filter((r) => matches(r, where));
          hit.forEach((r) => Object.assign(r, data));
          return { count: hit.length };
        },
      },
    },
  };
});

let actions: typeof import("./newsletter-actions");

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};
const subscribe = (email: string, extra = {}) =>
  actions.subscribeToNewsletter({ status: "idle" }, form({ email, elapsedMs: "20000", ...extra }));
const confirm = (token: string) =>
  actions.confirmNewsletterSubscription({ status: "idle" }, form({ token }));
const mails = () => h.sendMail.mock.calls.map(([m]) => m);
const lastToken = () =>
  /token=([\w-]+)/.exec(mails().filter((m) => /token=/.test(m.text)).at(-1).text)![1]!;

beforeEach(async () => {
  h.rows.length = 0;
  h.ip = "203.0.113.1";
  h.sendMail.mockReset().mockResolvedValue({ messageId: "m1" });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.resetModules(); // fresh in-memory rate limiters
  actions = await import("./newsletter-actions");
});

describe("subscribeToNewsletter", () => {
  it("sends only a confirmation link: no guide, no owner notice, no bcc", async () => {
    expect(await subscribe("A@Example.com")).toEqual({ status: "success" });
    expect(mails()).toHaveLength(1);
    expect(mails()[0]).toMatchObject({ to: "a@example.com" });
    expect(mails()[0].attachments).toBeUndefined();
    expect(mails()[0].bcc).toBeUndefined();
    expect(h.rows[0]).toMatchObject({ confirmedAt: null, incentiveSentAt: null });
    expect(h.rows[0]!.confirmTokenHash).not.toBe(lastToken());
  });

  it("sends nothing when the honeypot is filled", async () => {
    expect(await subscribe("a@example.com", { company: "x" })).toEqual({ status: "success" });
    expect(h.sendMail).not.toHaveBeenCalled();
    expect(h.rows).toHaveLength(0);
  });

  it.each([
    ["no timing", "a@example.com", { elapsedMs: "" }],
    ["malformed timing", "a@example.com", { elapsedMs: "-5" }],
    ["a submission under 3 seconds", "a@example.com", { elapsedMs: "2999" }],
    ["a blocked domain", "a@CoEduca.us", {}],
    ["a blocked subdomain", "a@mail.coeduca.us", {}],
  ])("drops %s without telling the bot", async (_name, email, extra) => {
    expect(await subscribe(email, extra)).toEqual({ status: "success" });
    expect(h.sendMail).not.toHaveBeenCalled();
    expect(h.rows).toHaveLength(0);
  });

  it("accepts lookalike domains and a form sent after 3 seconds", async () => {
    await subscribe("a@notcoeduca.us", { elapsedMs: "3000" });
    expect(mails()).toHaveLength(1);
  });

  it("mails an address once per cooldown, even for parallel submissions", async () => {
    await Promise.all([subscribe("a@example.com"), subscribe("a@example.com")]);
    h.ip = "203.0.113.2";
    expect(await subscribe("a@example.com")).toEqual({ status: "success" });
    expect(mails()).toHaveLength(1);
  });

  it("lets the visitor retry after a delivery failure", async () => {
    h.sendMail.mockRejectedValueOnce(new Error("smtp down"));
    expect((await subscribe("a@example.com")).status).toBe("error");
    expect((await subscribe("a@example.com")).status).toBe("success");
    expect(mails()).toHaveLength(2);
  });

  it("limits one visitor to 5 signups an hour without blocking others", async () => {
    for (let i = 0; i < 5; i++)
      expect((await subscribe(`u${i}@example.com`)).status).toBe("success");
    expect((await subscribe("u5@example.com")).status).toBe("error");
    h.ip = "203.0.113.2";
    expect((await subscribe("u6@example.com")).status).toBe("success");
    expect(mails()).toHaveLength(6);
  });

  it("keeps the earlier link working when a resend fails", async () => {
    await subscribe("a@example.com");
    const token = lastToken();
    h.rows[0]!.confirmSentAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
    h.sendMail.mockRejectedValueOnce(new Error("smtp down"));
    expect((await subscribe("a@example.com")).status).toBe("error");
    expect((await confirm(token)).status).toBe("success");
  });

  it("spends the shared quota only on emails that went out", async () => {
    h.sendMail.mockRejectedValueOnce(new Error("smtp down"));
    await subscribe("u0@example.com");
    await Promise.all([1, 2, 3].map(() => subscribe("u0@example.com")));
    for (let i = 1; i < 30; i++) {
      h.ip = `198.51.100.${i}`;
      expect((await subscribe(`u${i}@example.com`)).status).toBe("success");
    }
    expect(mails()).toHaveLength(31); // 30 delivered, 1 failed
  });

  it("answers the same for known and new addresses once the quota is spent", async () => {
    for (let i = 0; i < 30; i++) {
      h.ip = `198.51.100.${i}`;
      await subscribe(`u${i}@example.com`);
    }
    h.ip = "203.0.113.2";
    const known = await subscribe("u0@example.com");
    expect(known.status).toBe("error");
    expect(await subscribe("new@example.com")).toEqual(known);
  });

  it("caps confirmation emails across all visitors", async () => {
    for (let i = 0; i < 31; i++) {
      h.ip = `198.51.100.${i}`;
      expect((await subscribe(`u${i}@example.com`)).status).toBe(i < 30 ? "success" : "error");
    }
    expect(mails()).toHaveLength(30);
  });
});

describe("confirmNewsletterSubscription", () => {
  it("subscribes, then sends the guide and the owner notice exactly once", async () => {
    await subscribe("a@example.com");
    const token = lastToken();
    expect(await confirm(token)).toEqual({ status: "success" });
    expect(await confirm(token)).toEqual({ status: "success" });
    expect(h.rows[0]!.confirmedAt).toBeInstanceOf(Date);
    expect(mails()).toHaveLength(3);
    expect(mails()[1].attachments).toHaveLength(1);
    expect(mails()[2].subject).toBe("New newsletter subscriber");
  });

  it("rejects malformed, unknown and expired tokens", async () => {
    await subscribe("a@example.com");
    expect((await confirm("nope")).status).toBe("invalid");
    expect((await confirm("A".repeat(43))).status).toBe("invalid");
    h.rows[0]!.confirmExpiresAt = new Date(Date.now() - 1);
    expect((await confirm(lastToken())).status).toBe("invalid");
    expect(h.rows[0]!.confirmedAt).toBeNull();
    expect(mails()).toHaveLength(1);
  });

  it("retries the guide with the same link after a delivery failure", async () => {
    await subscribe("a@example.com");
    h.sendMail.mockRejectedValueOnce(new Error("smtp down"));
    expect((await confirm(lastToken())).status).toBe("error");
    expect(h.rows[0]!.incentiveSentAt).toBeNull();
    expect((await confirm(lastToken())).status).toBe("success");
    expect(h.rows[0]!.incentiveSentAt).toBeInstanceOf(Date);
  });

  it("sends one guide for parallel confirmations, which share its outcome", async () => {
    await subscribe("a@example.com");
    const token = lastToken();
    h.sendMail.mockRejectedValueOnce(new Error("smtp down"));
    const failed = await Promise.all([confirm(token), confirm(token)]);
    expect(failed.map((r) => r.status)).toEqual(["error", "error"]);
    expect(h.rows[0]!.incentiveSentAt).toBeNull();

    const retried = await Promise.all([confirm(token), confirm(token)]);
    expect(retried.map((r) => r.status)).toEqual(["success", "success"]);
    expect(mails().filter((m) => m.attachments)).toHaveLength(2); // 1 failed, 1 sent
  });

  it("still succeeds when only the owner notice fails", async () => {
    await subscribe("a@example.com");
    h.sendMail
      .mockResolvedValueOnce({ messageId: "guide" })
      .mockRejectedValueOnce(new Error("smtp down"));
    expect((await confirm(lastToken())).status).toBe("success");
    expect(h.rows[0]!.incentiveSentAt).toBeInstanceOf(Date);
  });

  it("clears an earlier unsubscribe only on confirmation", async () => {
    await subscribe("a@example.com");
    await confirm(lastToken());
    Object.assign(h.rows[0]!, { unsubscribedAt: new Date(), confirmSentAt: null });
    await subscribe("a@example.com");
    expect(h.rows[0]!.unsubscribedAt).not.toBeNull();
    await confirm(lastToken());
    expect(h.rows[0]!.unsubscribedAt).toBeNull();
  });
});
