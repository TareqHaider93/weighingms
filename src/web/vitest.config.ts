import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/**
 * The web package's own test setup.
 *
 * The tests render the real components into a DOM (jsdom), so what is asserted is what an operator
 * would see. The clock is the machine's own in the tests that do not care about the time, and the
 * tests that do care inject their own.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    name: "web",
    environment: "jsdom",
    globals: false,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts", "src/**/*.tsx"],
      exclude: [
        "src/**/*.test.ts",
        "src/**/*.test.tsx",
        "src/test/**",
        "src/main.tsx",
      ],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
});
