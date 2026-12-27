// @ts-check
import eslintConfigPrettier from "eslint-config-prettier/flat";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/coverage/**",
      "**/.wrangler/**",
      "playwright-report/**",
      "test-results/**",
      "spike/**",
      "spike-output/**",
      ".specify/**",
      ".claude/**",
      // Hidden acceptance tests: their imports only resolve once copied into the app they test.
      "factory/evals/tasks/**",
      "eslint.config.js",
    ],
  },
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: [
          "./tsconfig.e2e.json",
          "./apps/*/tsconfig.json",
          "./apps/*/tsconfig.node.json",
          "./.github/scripts/tsconfig.json",
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // node:test's describe/it return promises that the runner tracks itself.
    files: [".github/scripts/**/*.test.ts"],
    rules: { "@typescript-eslint/no-floating-promises": "off" },
  },
  eslintConfigPrettier,
);
