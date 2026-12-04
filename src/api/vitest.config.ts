import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "api",
    include: [
      "src/**/*.test.ts",
      "dummy-services/**/*.test.ts",
      "tests/**/*.test.ts",
    ],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts", "dummy-services/**/*.ts"],
      // main.ts (process wiring), the Prisma-backed repositories (need the generated client), type-only files,
      // test support and the seed command line are covered by the Docker-based tests or have no logic to test.
      exclude: [
        "src/**/*.test.ts",
        "dummy-services/**/*.test.ts",
        "tests/**/*.test.ts",
        "src/**/testing/**",
        "src/main.ts",
        "dummy-services/main.ts",
        "src/persistence/prisma-client.ts",
        "src/persistence/repository.ts",
        "src/auth/prisma-*.ts",
        "src/audit/prisma-*.ts",
        "src/audit/audit-repository.ts",
        "src/auth/operator.ts",
        "src/auth/operator-repository.ts",
        "src/auth/session-repository.ts",
        "src/auth/seed-operators-cli.ts",
        "src/orgatex/orgatex-types.ts",
        "src/orgatex/orgatex-port.ts",
        "src/containers/prisma-*.ts",
        "src/containers/container.ts",
        "src/containers/container-repository.ts",
        "src/containers/seed-containers-cli.ts",
        "src/configuration/prisma-*.ts",
        "src/configuration/configuration-repository.ts",
        "src/configuration/seed-configuration-cli.ts",
        "src/weighing-session/prisma-*.ts",
        "src/weighing-session/session-repository.ts",
      ],
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90 },
    },
  },
});
