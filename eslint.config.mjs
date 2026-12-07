import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

// Coding standard: strict typescript-eslint, no `any` (use `unknown`), unused variables are errors,
// no console in production code (use the logger), React hooks rules for the web app.
export default defineConfig(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "**/generated/**",
      ".specsmd/**",
      ".claude/**",
      "docs/**",
      "memory-bank/**",
    ],
  },
  js.configs.recommended,
  tseslint.configs.strict,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": "error",
      "no-console": "error",
    },
  },
  {
    files: [
      "**/*.test.ts",
      "**/*.test.tsx",
      "tests/**",
      "**/*.config.ts",
      "**/*.config.mjs",
    ],
    rules: { "no-console": "off" },
  },
  // Integration boundary (bolt 007): the dummy external systems are a separate process. The API never imports them
  // (it reaches them over HTTP through adapters), and they never import API business logic. They may use only the
  // logging, error-handling and configuration helpers of the API, and the shared kernel (@weighingms/shared).
  {
    files: ["src/api/src/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "(^|/)dummy-services(/|$)",
              message:
                "The API must not import the dummy services; call them over HTTP through an adapter.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/api/dummy-services/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              // Any import into the API's src folder except logging, errors and config.
              regex: "(^|/)src/(?!(logging|errors|config)(/|$))",
              message:
                "The dummy services must not import API business logic; only logging, errors, config and @weighingms/shared.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/web/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  // The scripts are Node programs, not application code: they run from the command line and
  // report to the terminal. They get the Node globals and may write to the console.
  {
    files: ["scripts/**/*.{mjs,js}"],
    languageOptions: {
      globals: {
        console: "readonly",
        fetch: "readonly",
        process: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        URL: "readonly",
      },
    },
    rules: { "no-console": "off" },
  },
  // The simulator control page is a plain static asset, not part of the application. It runs in the
  // browser, so the browser globals are defined; there is no bundler to tell ESLint about them.
  {
    files: ["src/api/dummy-services/simulator/public/**/*.js"],
    languageOptions: {
      globals: {
        document: "readonly",
        fetch: "readonly",
        window: "readonly",
      },
    },
  },
);
