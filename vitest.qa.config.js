import { defineConfig } from "vitest/config";
// Slower checks that need a browser or the network. See CLAUDE.md.
export default defineConfig({
  test: { include: ["tests/qa/**/*.test.js"], globals: true, testTimeout: 15_000, hookTimeout: 30_000, retry: 0 },
});
