"use client";
/** Always-visible wallet status in the header: the Hedera testnet account kept in this browser and the EVM wallet, if any. Never asks to connect by itself. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { loadWallet } from "@/lib/play";

type Eip1193 = { request: (a: { method: string }) => Promise<unknown>; on?: (e: string, f: (x: unknown) => void) => void };
const cut = (s: string) => (s.length > 12 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s);

export function WalletChip() {
  const [hedera, setHedera] = useState<string | null>(null);
  const [evm, setEvm] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setHedera(loadWallet()?.account ?? null);
    read();
    window.addEventListener("storage", read);
    window.addEventListener("foolproof-wallet", read);
    const eth = (window as unknown as { ethereum?: Eip1193 }).ethereum;
    eth?.request({ method: "eth_accounts" }).then((a) => setEvm(((a as string[])[0]) ?? null), () => undefined);
    eth?.on?.("accountsChanged", (a) => setEvm(((a as string[])[0]) ?? null));
    return () => { window.removeEventListener("storage", read); window.removeEventListener("foolproof-wallet", read); };
  }, []);
  const any = hedera || evm;
  return (
    <Link href="/wallet" className="walletchip" aria-label={any ? `Wallets: Hedera ${hedera ?? "not set"}, Base ${evm ?? "not connected"}` : "Connect a wallet"}>
      <Wallet size={15} aria-hidden />
      {any ? (
        <>
          <span className={`dot${hedera ? " on" : ""}`} aria-hidden />{hedera ? cut(hedera) : "Hedera"}
          <span className="sep" aria-hidden />
          <span className={`dot${evm ? " on" : ""}`} aria-hidden />{evm ? cut(evm) : "Base"}
        </>
      ) : "Connect wallet"}
    </Link>
  );
}
