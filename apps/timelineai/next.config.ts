import path from "node:path";
import { config as loadEnv } from "dotenv";
import type { NextConfig } from "next";

loadEnv({ path: path.join(process.cwd(), "../../.env.local") });
loadEnv({ path: path.join(process.cwd(), "../../.env") });

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: process.env.BUILD_STANDALONE === "true" ? "standalone" : undefined,
  basePath,
  transpilePackages: ["@asafarim/auth", "@asafarim/db", "@asafarim/storage", "@asafarim/theme-toggle", "@asafarim/ui", "@asafarim/timeline-contract", "@asafarim/tool-handoff", "@asafarim/safe-fetch"],
  outputFileTracingIncludes: {
    "**/*": [
      "../../node_modules/.pnpm/@prisma+client*/node_modules/.prisma/client/*.node",
      "../../node_modules/.pnpm/@prisma+client*/node_modules/@prisma/client/**",
      "../../node_modules/.prisma/client/*.node",
    ],
  },
  // No `images.remotePatterns`: timeline images are plain <img> tags. The
  // optimizer (/_next/image) skips the sign-in check, so a remote host allowed
  // here lets anyone make this server fetch images from it.
};

export default nextConfig;
