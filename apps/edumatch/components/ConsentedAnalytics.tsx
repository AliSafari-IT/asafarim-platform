"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ConsentGate } from "@asafarim/gdpr-be/react";
import type { UmamiConfig } from "@asafarim/ui/analytics";
import { isCountedPage } from "@/lib/analytics";

type PageView = Record<string, unknown>;
declare global {
  interface Window {
    umami?: { track: (view: (defaults: PageView) => PageView) => unknown };
  }
}

/** Counts the public pages with Umami, only after the visitor allowed statistics. */
export function ConsentedAnalytics({ umami }: { umami: UmamiConfig | null }) {
  if (!umami) return null;
  return (
    <ConsentGate category="analytics">
      <PublicPageViews umami={umami} />
    </ConsentGate>
  );
}

function PublicPageViews({ umami }: { umami: UmamiConfig }) {
  const pathname = usePathname();
  const counted = isCountedPage(pathname);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready && counted) window.umami?.track((view) => ({ ...view, url: pathname, title: document.title }));
  }, [ready, counted, pathname]);

  // Loaded on the first public page. Automatic tracking is off, because it would also count the private pages.
  if (!counted && !ready) return null;
  return (
    <Script
      src={umami.scriptUrl}
      data-website-id={umami.websiteId}
      data-domains={umami.domains}
      data-auto-track="false"
      onReady={() => setReady(true)}
    />
  );
}
