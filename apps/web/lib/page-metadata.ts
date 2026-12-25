import type { Metadata } from "next";
import { site } from "../content/site";

/**
 * Metadata of one page. Open Graph and Twitter fields are not merged with the
 * layout's, so a page that leaves them out is shared as the home page.
 */
export function pageMetadata({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      siteName: site.name,
      title,
      description,
      url: path,
      type: "website",
      locale: "en_US",
      images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
    },
    twitter: { card: "summary_large_image", title, description, images: ["/twitter-image"] },
  };
}
