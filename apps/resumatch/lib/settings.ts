import { z } from "zod";
import { getJobmatchDb } from "./db/client";

/**
 * Settings an administrator changes on /admin/settings, in ResuMatch's own
 * database. Used with ResuMatch's own accounts; the keys are the ones the
 * platform's Admin app uses, so nothing that reads a setting changes. No
 * stored value: the environment applies.
 */
const usd = z.number().min(0).max(100_000);
const model = z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/);

export const SETTINGS = {
  "resumatch.aiMonthlyBudgetUsd": usd,
  "resumatch.aiGlobalMonthlyBudgetUsd": usd,
  "resumatch.ai.openaiModel": model,
  "resumatch.ai.anthropicModel": model,
} as const;
export type SettingKey = keyof typeof SETTINGS;

const isKey = (key: string): key is SettingKey => Object.hasOwn(SETTINGS, key);

/** The stored value, else `fallback`. A database error throws: a budget that can't be read must not count as none. */
export async function getOwnSetting<T>(key: string, fallback: T): Promise<T> {
  if (!isKey(key)) return fallback;
  const row = await getJobmatchDb().appSetting.findUnique({ where: { key }, select: { value: true } });
  const parsed = row && SETTINGS[key].safeParse(row.value);
  return parsed?.success ? (parsed.data as T) : fallback;
}

export async function storedSettings(): Promise<Partial<Record<SettingKey, string>>> {
  const rows = await getJobmatchDb().appSetting.findMany({ select: { key: true, value: true } });
  return Object.fromEntries(rows.filter((row) => isKey(row.key)).map((row) => [row.key, String(row.value)]));
}

/** All or nothing. Null removes a stored value, so the environment applies again. False: a value is not valid, nothing is changed. */
export async function saveSettings(values: Partial<Record<SettingKey, unknown>>, adminId: string): Promise<boolean> {
  const db = getJobmatchDb();
  const writes = [];
  for (const [key, value] of Object.entries(values)) {
    if (!isKey(key)) return false;
    if (value === null) {
      writes.push(db.appSetting.deleteMany({ where: { key } }));
      continue;
    }
    const parsed = SETTINGS[key].safeParse(value);
    if (!parsed.success) return false;
    const data = { value: parsed.data, updatedBy: adminId };
    writes.push(db.appSetting.upsert({ where: { key }, create: { key, ...data }, update: data }));
  }
  // Prisma sends nothing before this line.
  await db.$transaction(writes);
  return true;
}
