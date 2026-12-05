import { defineProject } from "vitest/config";
export default defineProject({ test: { name: "@foolproof/shared", exclude: ["dist/**", "node_modules/**"] } });
