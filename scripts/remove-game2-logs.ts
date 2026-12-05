/** Read-only: decodes every 1v1 arena event from Blockscout (Base Sepolia) to see unclaimed backing and stakes. */
import fs from "node:fs";
import { decodeEventLog, formatEther, type Abi, type Hex } from "viem";
const ADDR = process.argv[2]!, ART = process.argv[3]!;
const abi = JSON.parse(fs.readFileSync(ART, "utf8")).abi as Abi;
let params = "", items: { topics: (Hex | null)[]; data: Hex; transaction_hash: string }[] = [];
for (let i = 0; i < 30; i++) {
  const r = await fetch(`https://base-sepolia.blockscout.com/api/v2/addresses/${ADDR}/logs${params}`);
  const b = (await r.json()) as { items: typeof items; next_page_params: Record<string, string> | null };
  items.push(...b.items);
  if (!b.next_page_params) break;
  params = "?" + new URLSearchParams(Object.entries(b.next_page_params).map(([k, v]) => [k, String(v)])).toString();
}
items = items.reverse();
const owed = new Map<string, bigint>();
for (const it of items) {
  try {
    const ev = decodeEventLog({ abi, data: it.data, topics: it.topics.filter(Boolean) as [Hex, ...Hex[]] }) as unknown as { eventName: string; args: Record<string, unknown> };
    const a = ev.args;
    const id = String(a.fightId ?? a.warId ?? "").slice(0, 10);
    const amt = a.amount as bigint | undefined;
    console.log(ev.eventName, id, a.backer ?? a.agent ?? a.winner ?? a.to ?? "", amt !== undefined ? formatEther(amt) : "", a.onAttacker ?? a.onAttackers ?? a.attackerWon ?? a.attackersWon ?? "");
  } catch { /* unknown */ }
}
void owed;
