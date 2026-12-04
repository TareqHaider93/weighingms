import { defineConfig } from "vitest/config";

// Projects: `shared` and `api` are unit tests; `db` needs the Docker MongoDB replica set and is run on its own.
// `web` is the operator terminal's component tests, which run in a DOM (jsdom).
export default defineConfig({
  test: {
    projects: ["src/shared", "src/api", "src/web", "tests"],
  },
});
