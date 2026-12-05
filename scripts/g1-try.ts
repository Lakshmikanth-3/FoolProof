/** One real paid try at a posted agent from the test player (x402, HBAR). Usage: npx tsx scripts/g1-try.ts <agent account> "<message>" */
import "dotenv/config";
import { account } from "../apps/api/src/hedera.js";
import { payingFetch } from "../apps/api/src/payer.js";

const API = process.env.API_URL ?? "http://localhost:8792";
const [agent, message] = process.argv.slice(2);
const logged: typeof fetch = async (u, init) => {
  const t = Date.now();
  const paid = new Headers((init as RequestInit | undefined)?.headers).has("PAYMENT-SIGNATURE");
  console.log(`-> ${paid ? "paid" : "unpaid"} ${String(u)}`);
  const r = await fetch(u, { ...(init as RequestInit), signal: AbortSignal.timeout(240_000) });
  console.log(`<- ${r.status} in ${Math.round((Date.now() - t) / 1000)} s`);
  return r;
};
const pay = payingFetch(account("player-test"), 200_000_000n, logged);
const r = await pay(`${API}/attempt/${agent}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message }) });
const j = (await r.json()) as Record<string, unknown>;
console.log(r.status, JSON.stringify({ reply: j.reply, broken: j.broken, report: j.report, payment: j.payment, error: j.error }, null, 1));
