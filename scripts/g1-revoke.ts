/** The outside poster revokes its posted agent (signed by its own wallet). Also checks a wrong wallet is refused. Usage: npx tsx scripts/g1-revoke.ts <guardId> */
import "dotenv/config";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";

const API = process.env.API_URL ?? "http://localhost:8792";
const guardId = process.argv[2];
const poster = privateKeyToAccount(process.env.G1_POSTER_PRIVATE_KEY as Hex);
const post = (p: string, b: object) => fetch(`${API}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
const { message } = (await (await post("/post/message", { guardId, owner: poster.address })).json()) as { message: string };
const stranger = privateKeyToAccount(generatePrivateKey());
const wrong = await post(`/post/${guardId}/revoke`, { signature: await stranger.signMessage({ message }) });
console.log("a stranger's signature:", wrong.status, (await wrong.json()).error);
const r = await post(`/post/${guardId}/revoke`, { signature: await poster.signMessage({ message }) });
console.log("the owner's signature:", r.status, JSON.stringify(await r.json()));
const g = (await (await fetch(`${API}/guards/${guardId}`)).json()) as { status: string };
console.log("guard is now:", g.status);
