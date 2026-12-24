import type { ResuMatchAiProvider } from "../env";
import { getPlatformSetting } from "../platform-settings";

/** Admin-console setting key per provider (Settings → AI providers). */
const MODEL_SETTING_KEYS: Partial<Record<ResuMatchAiProvider, string>> = {
  openai: "resumatch.ai.openaiModel",
  anthropic: "resumatch.ai.anthropicModel",
};

/**
 * The model a ResuMatch AI step calls for `provider`: the admin-console
 * override when one is set, else `envDefault` (the step's own
 * OPENAI_MODEL/ANTHROPIC_MODEL-derived or pinned value). Every AI step
 * resolves its model here, so one admin choice applies to all of them and
 * no two steps of one run end up on different models.
 *
 * Unchanged, never sent to settings: `fixture` (a fixed test double) and a
 * step's `*-unconfigured` placeholder (a provider that step has no adapter
 * for). Degrades to `envDefault` on any settings-API failure.
 */
export async function resolveModelVersion(provider: ResuMatchAiProvider, envDefault: string): Promise<string> {
  const settingKey = MODEL_SETTING_KEYS[provider];
  if (!settingKey || envDefault.endsWith("-unconfigured")) return envDefault;
  return getPlatformSetting(settingKey, envDefault);
}
