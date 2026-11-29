import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  UMAMI_COLLECT_ORIGIN,
  UMAMI_SCRIPT_ORIGIN,
  UMAMI_WEBSITES,
  UmamiScript,
  umamiConfig,
} from "./analytics";

describe("umamiConfig", () => {
  it("is off outside production builds", () => {
    expect(umamiConfig("web", { NODE_ENV: "development" })).toBeNull();
    expect(umamiConfig("web", { NODE_ENV: "test" })).toBeNull();
  });

  it("defaults to the app's own website on analytics.asafarim.site, counting only on its domain", () => {
    expect(umamiConfig("resumatch", { NODE_ENV: "production" })).toEqual({
      websiteId: "3b6a72fd-37a0-44fe-8a25-8b15e2bc6dcd",
      scriptUrl: "https://analytics.asafarim.site/script.js",
      domains: "resumatch.asafarim.com",
    });
  });

  it("takes the website id, script and domains from env", () => {
    expect(
      umamiConfig("web", {
        NODE_ENV: "production",
        UMAMI_WEBSITE_ID: "abc",
        UMAMI_SCRIPT_URL: "https://stats.example.com/s.js",
        UMAMI_DOMAINS: "a.example.com,b.example.com",
      })
    ).toEqual({
      websiteId: "abc",
      scriptUrl: "https://stats.example.com/s.js",
      domains: "a.example.com,b.example.com",
    });
  });

  it("is turned off by an empty website id", () => {
    expect(
      umamiConfig("web", { NODE_ENV: "production", UMAMI_WEBSITE_ID: "" })
    ).toBeNull();
  });

  it("gives every app its own website id and domain", () => {
    const ids = Object.values(UMAMI_WEBSITES).map((w) => w.id);
    const domains = Object.values(UMAMI_WEBSITES).map((w) => w.domain);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(domains).size).toBe(domains.length);
    expect(Object.keys(UMAMI_WEBSITES)).toHaveLength(12);
  });

  it("loads from and posts to the same origin, which CSPs must allow", () => {
    expect(UMAMI_SCRIPT_ORIGIN).toBe("https://analytics.asafarim.site");
    expect(UMAMI_COLLECT_ORIGIN).toBe(UMAMI_SCRIPT_ORIGIN);
  });
});

describe("UmamiScript", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("renders the deferred tracker with the app's website id, its domain and the nonce", () => {
    vi.stubEnv("NODE_ENV", "production");
    const html = renderToStaticMarkup(<UmamiScript app="hub" nonce="n1" />);
    expect(html).toBe(
      `<script defer="" src="https://analytics.asafarim.site/script.js" data-website-id="${UMAMI_WEBSITES.hub.id}" data-domains="hub.asafarim.com" nonce="n1"></script>`
    );
  });

  it("renders nothing in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(renderToStaticMarkup(<UmamiScript app="hub" />)).toBe("");
  });
});
