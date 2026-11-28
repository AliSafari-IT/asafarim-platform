import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_UMAMI_WEBSITE_ID, UmamiScript, umamiConfig } from "./analytics";

describe("umamiConfig", () => {
  it("is off outside production builds", () => {
    expect(umamiConfig({ NODE_ENV: "development" })).toBeNull();
    expect(umamiConfig({ NODE_ENV: "test" })).toBeNull();
  });

  it("defaults to the shared ASafariM website on Umami Cloud", () => {
    expect(umamiConfig({ NODE_ENV: "production" })).toEqual({
      websiteId: DEFAULT_UMAMI_WEBSITE_ID,
      scriptUrl: "https://cloud.umami.is/script.js",
      domains: undefined,
    });
  });

  it("takes the website id, script and domains from env", () => {
    expect(
      umamiConfig({
        NODE_ENV: "production",
        UMAMI_WEBSITE_ID: "abc",
        UMAMI_SCRIPT_URL: "https://stats.example.com/s.js",
        UMAMI_DOMAINS: "a.example.com,b.example.com",
      }),
    ).toEqual({
      websiteId: "abc",
      scriptUrl: "https://stats.example.com/s.js",
      domains: "a.example.com,b.example.com",
    });
  });

  it("is turned off by an empty website id", () => {
    expect(umamiConfig({ NODE_ENV: "production", UMAMI_WEBSITE_ID: "" })).toBeNull();
  });
});

describe("UmamiScript", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("renders the deferred tracker with the website id and nonce", () => {
    vi.stubEnv("NODE_ENV", "production");
    const html = renderToStaticMarkup(<UmamiScript nonce="n1" />);
    expect(html).toBe(
      `<script defer="" src="https://cloud.umami.is/script.js" data-website-id="${DEFAULT_UMAMI_WEBSITE_ID}" nonce="n1"></script>`,
    );
  });

  it("renders nothing in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(renderToStaticMarkup(<UmamiScript />)).toBe("");
  });
});
