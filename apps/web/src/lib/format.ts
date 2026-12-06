export { hbar, eth, weiToHbar, short, hashscanAccount, hashscanTopic, basescanAddress, basescanTx, etherscanTx, ensApp } from "@foolproof/shared";

/** Open to play: live and still inside its round (a live agent whose round ended is waiting for settlement). */
export const isOpen = (g: { status: string; roundEnds: string }, now = Date.now()): boolean => g.status === "live" && Date.parse(g.roundEnds) > now;
