import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineProject } from "vitest/config";

// Vite bundles this file before running it, which defines __dirname as the config's own folder.
export default defineProject({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: { name: "@foolproof/web", include: ["test/**/*.test.{ts,tsx}"], setupFiles: [path.resolve(__dirname, "test/setup.ts")] },
});
