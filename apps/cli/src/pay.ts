/** x402 paying client for the player's Hedera account. Spend controls stay on: HBAR only, on hedera:testnet, capped per payment. */
import { x402Client } from "@x402/core/client";
import { wrapFetchWithPayment } from "@x402/fetch";
import { createClientHederaSigner } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import type { Wallet } from "./wallet.js";

export function payingFetch(w: Wallet, maxTinybar: bigint): typeof fetch {
  const signer = createClientHederaSigner(w.hederaAccountId, w.hederaKey, { network: "hedera:testnet" });
  const client = x402Client.fromConfig({
    schemes: [{ network: "hedera:testnet", client: new ExactHederaScheme(signer) }],
    spendControls: { allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: maxTinybar.toString() }] },
  });
  return wrapFetchWithPayment(fetch, client);
}
