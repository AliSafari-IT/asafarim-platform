"use client";

import Script from "next/script";
import { ConsentGate } from "@asafarim/gdpr-be/react";
import type { UmamiConfig } from "@asafarim/ui/analytics";

/**
 * Loads Umami only after the visitor allowed statistics. It sets no cookie, but the Belgian Data Protection Authority
 * says that counting visits is generally not exempt from consent. `umami` is resolved on the server from the env.
 */
export function ConsentedAnalytics({ umami }: { umami: UmamiConfig | null }) {
  if (!umami) return null;
  return (
    <ConsentGate category="analytics">
      <Script src={umami.scriptUrl} data-website-id={umami.websiteId} data-domains={umami.domains} />
    </ConsentGate>
  );
}
