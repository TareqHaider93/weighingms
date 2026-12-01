import { defineConfig } from "vitest/config";

// Project `db`: needs the Docker MongoDB replica set (`pnpm db:up`) and the generated Prisma client.
// Run on its own with `pnpm test:db`; it is deliberately not part of `pnpm test`.
export default defineConfig({
  test: {
    name: "db",
    include: ["database/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
