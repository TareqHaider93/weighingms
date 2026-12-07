import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * The proof that the stylesheet is actually **wired in**.
 *
 * The stylesheet was written long before it was imported: `app.css` held the mockup's whole
 * visual language and nothing ever imported it, so the app rendered completely unstyled. These
 * tests are about the wiring, not about the rules — a rule's own shape is proved by the
 * accessibility tests that read the sheet.
 *
 * **The rule that matters is the one that cannot be got wrong:** the import lives in `main.tsx`,
 * which is Vite's entry point and is never imported by a test. So this test asserts the thing
 * that would have caught the bug: the entry point imports the sheet, and the sheet is the mockup's.
 */

const here = dirname(fileURLToPath(import.meta.url));

/** The path of a file in the web app's source tree. */
function sourcePath(relative: string): string {
  return resolve(here, "../..", relative);
}

describe("the stylesheet", () => {
  it("is imported by the entry point", () => {
    const entry = readFileSync(sourcePath("src/main.tsx"), "utf8");

    expect(entry).toContain('import "./styles/app.css";');
  });

  it("is imported before the components, so the cascade is unambiguous", () => {
    const entry = readFileSync(sourcePath("src/main.tsx"), "utf8");
    const css = entry.indexOf('import "./styles/app.css";');
    const app = entry.indexOf('from "./App"');

    expect(css).toBeGreaterThan(-1);
    expect(app).toBeGreaterThan(-1);
    expect(css).toBeLessThan(app);
  });

  it("holds the mockup's own palette, so the app and the mockup are one thing", () => {
    const sheet = readFileSync(sourcePath("src/styles/app.css"), "utf8");

    // The mockup's own tokens, read out of `docs/customize-weighing-station.html`.
    expect(sheet).toContain("--hmi-bg: #12161c");
    expect(sheet).toContain("--hmi-ink: #e9eef4");
    expect(sheet).toContain("--steel: #5b8cc4");
    expect(sheet).toContain("--ok: #2fbf6b");
    expect(sheet).toContain("--over: #e8503a");
  });

  it("holds the mockup's own layout, so the screens are built from the same shapes", () => {
    const sheet = readFileSync(sourcePath("src/styles/app.css"), "utf8");

    // The two-column weighing stage, the three-cell readout and the rail.
    expect(sheet).toContain("grid-template-columns: 340px 1fr");
    expect(sheet).toContain("grid-template-columns: 1.5fr 1fr 1fr");
    expect(sheet).toContain(".rail {");
    expect(sheet).toContain(".readout {");
  });

  it("holds the mockup's own four action keys", () => {
    const sheet = readFileSync(sourcePath("src/styles/app.css"), "utf8");

    expect(sheet).toContain(".action-keys {");
    expect(sheet).toContain(".action-override {");
  });

  it("styles the four classes the components use that had no rule at all", () => {
    const sheet = readFileSync(sourcePath("src/styles/app.css"), "utf8");

    expect(sheet).toContain(".weigh-screen {");
    expect(sheet).toContain(".completion-side {");
    expect(sheet).toContain(".supervisor-report {");
    expect(sheet).toContain(".queue-row:hover td {");
  });

  it("does not advertise a zone the station does not have", () => {
    const sheet = readFileSync(sourcePath("src/styles/app.css"), "utf8");

    // The station has three zones (D-4): under, acceptable and over. A fourth would be a zone the
    // station cannot be in.
    expect(sheet).not.toContain('data-zone="near"');
  });
});
