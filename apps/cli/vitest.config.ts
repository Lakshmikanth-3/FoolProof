import { defineProject } from "vitest/config";
export default defineProject({ test: { name: "foolproof-cli", include: ["test/**/*.test.ts"] } });
