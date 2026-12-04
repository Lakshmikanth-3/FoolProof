/** Reads from the FoolProof API (public data, no key needed). */
import type { EnsAgent, Fight, Fighter, Guard, Ledger, Price, Rules } from "@foolproof/shared";
import { API_URL } from "./paths.js";

export async function getJson<T>(p: string, base = API_URL): Promise<T> {
  const res = await fetch(`${base}${p}`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${base}${p} answered ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return (await res.json()) as T;
}

export const api = {
  guards: async () => (await getJson<{ guards: Guard[] }>("/guards")).guards,
  guard: (id: string) => getJson<Guard>(`/guards/${id}`),
  price: (agent: string) => getJson<Price>(`/price/${agent}`),
  fights: async () => (await getJson<{ fights: Fight[] }>("/fights")).fights,
  fight: (id: string) => getJson<Fight>(`/fights/${id}`),
  fighters: async () => (await getJson<{ fighters: Fighter[] }>("/fighters")).fighters,
  agents: async () => (await getJson<{ agents: EnsAgent[] }>("/ens/agents")).agents,
  ledger: (agent: string) => getJson<Ledger>(`/ledger/${agent}`),
  rules: () => getJson<Rules>("/rules"),
};
