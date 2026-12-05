/** Local Node server for the API (the same Hono app is deployed to Vercel). Run: npx tsx apps/api/src/serve.ts */
import "dotenv/config";
import { serve } from "@hono/node-server";
import { buildApp, loadDeps } from "./app.js";
import { processOutsideAiQueue } from "./attempt.js";

const port = Number(process.env.PORT ?? 8787);
const deps = loadDeps();
const app = buildApp(deps);
// outside AI reports Rhizo was too busy for are bought again every minute (Vercel: POST /jobs/outside-ai from a cron)
setInterval(() => void processOutsideAiQueue(deps).catch((e) => console.error("outside-ai queue:", e instanceof Error ? e.message : e)), 60_000);
serve({ fetch: app.fetch, port }, (info) => console.log(`FoolProof API on http://localhost:${info.port}`));
