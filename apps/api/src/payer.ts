/**
 * x402 paying client for one of our own Hedera accounts (official @x402/fetch + ExactHederaScheme).
 * Spend controls stay on: only HBAR (asset 0.0.0) on hedera:testnet, and at most `maxTinybar` per payment.
 */
import { x402Client } from "@x402/core/client";
import { wrapFetchWithPayment } from "@x402/fetch";
import { createClientHederaSigner } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import type { Account } from "./hedera.js";

export function payingFetch(a: Account, maxTinybar: bigint): typeof fetch {
  const signer = createClientHederaSigner(a.id, a.key, { network: "hedera:testnet" });
  const client = x402Client.fromConfig({
    schemes: [{ network: "hedera:testnet", client: new ExactHederaScheme(signer) }],
    spendControls: { allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: maxTinybar.toString() }] },
  });
  return wrapFetchWithPayment(fetch, client);
}
