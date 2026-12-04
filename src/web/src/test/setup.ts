import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

/**
 * The test setup for the web package.
 *
 * The DOM matchers come from `@testing-library/jest-dom`, so the tests read as behaviour ("the
 * error is on screen") rather than as attribute plumbing. The cleanup between tests is what
 * keeps one test's DOM out of the next one's queries.
 */
afterEach(() => {
  cleanup();
});
