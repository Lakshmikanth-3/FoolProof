import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.next/**", "contracts/artifacts/**", "contracts/cache/**", "coverage/**", "plugin/cli/**", "apps/web/test-results/**", "apps/web/playwright-report/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // plain Node scripts (the plugin's hooks and the bundler) run outside TypeScript
    files: ["plugin/scripts/**/*.mjs", "apps/cli/scripts/**/*.mjs"],
    languageOptions: { globals: { process: "readonly", console: "readonly", fetch: "readonly", AbortSignal: "readonly", URL: "readonly", Buffer: "readonly" } },
  },
  {
    // the screenshot script runs in Node, with callbacks that run in the browser page
    files: ["apps/web/scripts/shots.mjs"],
    languageOptions: { globals: { process: "readonly", console: "readonly", localStorage: "readonly", document: "readonly", window: "readonly" } },
  },
  {
    files: ["scripts/**/*.cjs"],
    languageOptions: { globals: { require: "readonly", console: "readonly" } },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
);
