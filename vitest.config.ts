import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // "server-only" throws outside Next's server build; tests run server code directly.
      "server-only": fileURLToPath(new URL("./src/test/serverOnly.ts", import.meta.url)),
    },
  },
  test: { include: ["src/**/*.test.ts", "pipeline/**/*.test.ts"] },
});
