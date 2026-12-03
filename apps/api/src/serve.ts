/** Local Node server for the API (the same Hono app is deployed to Vercel). Run: npx tsx apps/api/src/serve.ts */
import "dotenv/config";
import { serve } from "@hono/node-server";
import { buildApp, loadDeps } from "./app.js";

const port = Number(process.env.PORT ?? 8787);
const app = buildApp(loadDeps());
serve({ fetch: app.fetch, port }, (info) => console.log(`FoolProof API on http://localhost:${info.port}`));
