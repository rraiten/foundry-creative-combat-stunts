import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/{unit,integration}/**/*.test.js"],
    globals: true,
    coverage: {
      include: ["scripts/**"],
      reporter: ["text", "html"],
      thresholds: { statements: 90, lines: 90, functions: 90, branches: 80 },
    },
  },
});
