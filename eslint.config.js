import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.next/**", "contracts/artifacts/**", "contracts/cache/**", "coverage/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
