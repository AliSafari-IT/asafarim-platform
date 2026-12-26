import { DEFAULT_LABELS, type LabelOverrides } from "@asafarim/access-control/react";

/** The access forms' texts in the visitor's language, from lib/i18n/accounts.ts. */
export function accessLabels(t: (key: string) => string): LabelOverrides {
  const group = (name: string, keys: string[]) => Object.fromEntries(keys.map((key) => [key, t(`resumatch.access.${name}${key}`)]));
  const { reasons, statuses, ...texts } = DEFAULT_LABELS;
  return {
    ...group("", Object.keys(texts)),
    reasons: group("reasons.", Object.keys(reasons)),
    statuses: group("statuses.", Object.keys(statuses)),
  };
}
