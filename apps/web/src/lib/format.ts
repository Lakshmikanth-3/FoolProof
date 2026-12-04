const TINYBAR = 100_000_000n;

/** Tinybars as HBAR with at most `max` decimals (rounded down), e.g. "0.1082". */
export function hbar(tinybar: string | bigint, max = 4): string {
  const v = BigInt(tinybar);
  const neg = v < 0n;
  const a = neg ? -v : v;
  const whole = a / TINYBAR;
  let frac = (a % TINYBAR).toString().padStart(8, "0").slice(0, max).replace(/0+$/, "");
  if (frac.length === 0) frac = "";
  return `${neg ? "-" : ""}${whole}${frac ? "." + frac : ""}`;
}

/** Wei as ETH with at most `max` decimals (rounded down). */
export function eth(wei: string | bigint, max = 6): string {
  const v = BigInt(wei);
  const whole = v / 10n ** 18n;
  const frac = (v % 10n ** 18n).toString().padStart(18, "0").slice(0, max).replace(/0+$/, "");
  return `${whole}${frac ? "." + frac : ""}`;
}

/** Vault pool in HBAR at the labelled rate. */
export function weiToHbar(wei: string | bigint, weiPerHbar: string | bigint): string {
  const scaled = (BigInt(wei) * 10_000n) / BigInt(weiPerHbar);
  return hbar((scaled * TINYBAR) / 10_000n);
}

export const short = (h: string, a = 8, b = 6): string => (h.length > a + b + 3 ? `${h.slice(0, a)}…${h.slice(-b)}` : h);

export const hashscanAccount = (id: string): string => `https://hashscan.io/testnet/account/${id}`;
export const hashscanTopic = (id: string): string => `https://hashscan.io/testnet/topic/${id}`;
export const basescanAddress = (a: string): string => `https://sepolia.basescan.org/address/${a}`;
export const basescanTx = (h: string): string => (h.startsWith("http") ? h : `https://sepolia.basescan.org/tx/${h}`);
export const etherscanTx = (h: string): string => (h.startsWith("http") ? h : `https://sepolia.etherscan.io/tx/${h}`);
export const ensApp = (name: string): string => `https://sepolia.app.ens.domains/${name}`;
