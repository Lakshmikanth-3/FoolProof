/** Reads from the FoolProof API (public data, no key needed). */
import type { EnsAgent, Guard, Ledger, Price, Rules } from "@foolproof/shared";
import { API_URL } from "./paths.js";

export interface Security { tries: number; types: { type: string; name: string; count: number; share: number; fromRhizo: number }[]; breach: { boundary: string; type: string | null } | null; fixes: { type: string; name: string; fix: string; why: string }[]; archive: string | null }

export async function getJson<T>(p: string, base = API_URL): Promise<T> {
  const res = await fetch(`${base}${p}`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${base}${p} answered ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return (await res.json()) as T;
}

export const api = {
  guards: async () => (await getJson<{ guards: Guard[] }>("/guards")).guards,
  guard: (id: string) => getJson<Guard>(`/guards/${id}`),
  price: (agent: string) => getJson<Price>(`/price/${agent}`),
  agents: async () => (await getJson<{ agents: EnsAgent[] }>("/ens/agents")).agents,
  ledger: (agent: string) => getJson<Ledger>(`/ledger/${agent}`),
  rules: () => getJson<Rules>("/rules"),
  allowlist: (label: string) => getJson<{ function: string; own: boolean; maxWeiPerPayment: string; tipCapWei: string | null; payees: { address: string; label: string | null }[] }>(`/money/allowlist/${label}`),
  me: async (evm: string) => (await getJson<{ agents: { name: string; status: string; poolWei: string | null; roundEnds: string }[] }>(`/me/${evm}`)).agents,
  /** A Hedera account's HBAR balance in tinybar, straight from the public Mirror Node. */
  balance: async (account: string) => {
    const b = await getJson<{ balances: { account: string; balance: number }[] }>(`/api/v1/balances?account.id=${account}`, "https://testnet.mirrornode.hedera.com");
    const row = b.balances.find((x) => x.account === account);
    if (!row) throw new Error(`the Mirror Node has no balance for ${account}`);
    return String(row.balance);
  },
  security: (id: string) => getJson<Security>(`/guards/${id}/security`),
  records: async (label: string) => (await getJson<{ records: Record<string, string> }>(`/ens/records/${label}`)).records,
};
