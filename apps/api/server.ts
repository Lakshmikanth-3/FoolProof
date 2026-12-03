/**
 * Vercel entry (zero-config Hono detection: a root `server.ts` that imports hono and default-exports the app).
 * https://vercel.com/docs/frameworks/backend/hono
 */
import type { Hono } from "hono";
import { buildApp, loadDeps } from "./src/app.js";

const app: Hono = buildApp(loadDeps()) as unknown as Hono;
export default app;
