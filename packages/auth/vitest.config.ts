import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // next-auth imports "next/server" without an extension, which plain Node
    // ESM can't resolve; going through Vite can.
    server: { deps: { inline: ["next-auth"] } },
  },
});
