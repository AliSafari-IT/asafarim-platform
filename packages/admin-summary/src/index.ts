import { z } from "zod";

/**
 * What an app tells the admin control station about itself: totals only.
 *
 * ADR 0005 (asafarim-docs, ventures/asafarim-os/adr) lets apps exchange reports that contain no personal data. This
 * contract enforces that as far as a schema can: every object is strict, so an extra field such as a user list is
 * refused, and the few free texts are short labels that may not hold an e-mail address. Names stay in the app's own
 * admin area.
 *
 * It is plain JSON, so an app in another language (RFFM's API is Python) can serve it without this package.
 * A change that older readers would refuse needs a new `ADMIN_SUMMARY_SCHEMA`.
 */
export const ADMIN_SUMMARY_SCHEMA = "asafarim-admin-summary/1";

/** Where every app serves it: `GET`, with `Authorization: Bearer <the app's own key>`. */
export const ADMIN_SUMMARY_PATH = "/api/internal/admin-summary";

const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const key = z
  .string()
  .max(60)
  .regex(/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/);
const label = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (text) => !text.includes("@"),
    "a label must not contain an e-mail address"
  );
/** Integer USD micros as a string: 1 USD = "1000000". */
const micros = z.string().regex(/^\d{1,18}$/);

export const AdminSummarySchema = z.strictObject({
  schema: z.literal(ADMIN_SUMMARY_SCHEMA),
  app: key,
  version: z.string().min(1).max(40).nullable(),
  generatedAt: z.iso.datetime(),
  users: z.strictObject({
    total: count,
    newLast7Days: count,
    /** null: this app doesn't measure it. Never a placeholder 0. */
    activeLast7Days: count.nullable(),
  }),
  /** null: this app makes no paid AI calls. */
  ai: z
    .strictObject({
      /** Known spend since the first of the month, UTC. */
      monthMicros: micros,
      /** Calls this month whose cost isn't known, and so isn't in `monthMicros`. */
      unpricedCalls: count,
      /** null: no app-wide budget is set. */
      budgetMicros: micros.nullable(),
    })
    .nullable(),
  /** Problems that ask for a person. Leave out what is fine. */
  attention: z
    .array(
      z.strictObject({
        key,
        label,
        count: count.min(1),
        severity: z.enum(["warning", "danger"]),
      })
    )
    .max(20),
  /** The app's own totals, in the order to show them. */
  metrics: z.array(z.strictObject({ key, label, value: count })).max(20),
});

export type AdminSummary = z.infer<typeof AdminSummarySchema>;
export type AdminSummaryAttention = AdminSummary["attention"][number];
