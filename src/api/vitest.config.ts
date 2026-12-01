import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "api",
    include: ["src/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // main.ts (process wiring), prisma-client.ts (needs the generated client) and repository.ts (types only)
      // are covered by the Docker-based tests instead.
      exclude: [
        "src/**/*.test.ts",
        "src/main.ts",
        "src/persistence/prisma-client.ts",
        "src/persistence/repository.ts",
      ],
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90 },
    },
  },
});
