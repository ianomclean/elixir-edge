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
      "eslint.config.js",
    ],
  },
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.e2e.json", "./apps/*/tsconfig.json", "./apps/*/tsconfig.node.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  eslintConfigPrettier,
);
