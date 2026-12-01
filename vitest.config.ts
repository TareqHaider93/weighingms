import { defineConfig } from "vitest/config";

// Projects: `shared` and `api` are unit tests; `db` needs the Docker MongoDB replica set and is run on its own.
export default defineConfig({
  test: {
    projects: ["src/shared", "src/api", "tests"],
  },
});
