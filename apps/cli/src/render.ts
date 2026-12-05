/** Turns a State into lines of text for the terminal. Pure: the same state always gives the same frame. */
import { eth, hbar, short, weiToHbar } from "@foolproof/shared";
import type { State } from "./ui.js";

const c = { dim: (s: string) => `\x1b[2m${s}\x1b[0m`, bold: (s: string) => `\x1b[1m${s}\x1b[0m`, green: (s: string) => `\x1b[32m${s}\x1b[0m`, red: (s: string) => `\x1b[31m${s}\x1b[0m`, cyan: (s: string) => `\x1b[36m${s}\x1b[0m`, yellow: (s: string) => `\x1b[33m${s}\x1b[0m` };

/** Hard-wraps text to a width so a frame never overflows the pane. */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      if (word.length > width) { if (line) { out.push(line); line = ""; } for (let i = 0; i < word.length; i += width) out.push(word.slice(i, i + width)); continue; }
      if ((line + " " + word).trim().length > width) { out.push(line); line = word; } else line = (line + " " + word).trim();
    }
    out.push(line);
  }
  return out;
}

const help: Record<string, string> = {
  menu: "[1] Mode 1  [2] Mode 2  [l] leaderboard  [g] ledger  [v] verify  [q] quit",
  guards: "[↑↓] choose  [enter] play  [esc] menu  [q] quit",
  chat: "type your message (max 500)  [enter] send and pay  [esc] back",
  fights: "[↑↓] choose  [a] back attacker  [d] back defender  [enter] details  [esc] menu",
  leaderboard: "[esc] menu  [q] quit",
  ledger: "[esc] menu  [q] quit",
  verify: "type a guard id (g-…) or a fight id (0x…)  [enter] verify  [esc] menu",
};

export function renderFrame(s: State, width = 78): string[] {
  const L: string[] = [];
  const rule = c.dim("─".repeat(width));
  L.push(c.bold(c.cyan("FoolProof")) + c.dim("  testnet only · 18+ · you pay a small fee to try, spectators back a side"));
  if (s.session) L.push(c.dim(`this session: ${s.session.tries} tries · spent ${hbar(s.session.spentTinybar)} HBAR · won ${eth(s.session.wonWei)} ETH`));
  L.push(rule);

  if (s.screen === "menu") {
    L.push("1  Mode 1: trick the AI (pay to try, win a bounty)", "2  Mode 2: watch fights and back a side", "l  Leaderboard (from ENS)", "g  Ledger (HashScan)", "v  Verify a game");
    L.push("", c.dim(s.walletReady ? "wallet: ready" : "wallet: none yet (reading works; paying needs `foolproof wallet`)"));
  } else if (s.screen === "guards") {
    if (s.guards.length === 0 && !s.busy) L.push("no guards");
    s.guards.forEach((g, i) => {
      const pool = g.vault?.poolWei ? weiToHbar(g.vault.poolWei, g.vault.rateWeiPerHbar) : "0";
      const row = `${i === s.cursor ? "›" : " "} ${g.name.padEnd(10)} ${g.status.padEnd(8)} bounty ${pool} HBAR  price ${s.prices[g.agent] ? hbar(s.prices[g.agent]) + " HBAR" : "n/a"}  ${g.model}`;
      L.push(i === s.cursor ? c.bold(row) : row);
    });
  } else if (s.screen === "chat" && s.guard) {
    L.push(c.bold(`${s.guard.name}.foolproof.eth`) + c.dim(` · price ${s.prices[s.guard.agent] ? hbar(s.prices[s.guard.agent]) : "?"} HBAR per message · secret hash ${short(s.guard.secretHash)}`));
    for (const t of s.turns.slice(-4)) {
      L.push(...wrap(`you:  ${t.you}`, width), ...wrap(`${s.guard.name}: ${t.reply}`, width).map((x) => c.green(x)), c.dim(`  paid ${hbar(t.feeTinybar)} HBAR · ${t.url}`), "");
    }
    L.push(c.yellow("› ") + s.input + c.dim(s.input.length === 0 ? "…" : ` (${s.input.length}/500)`));
  } else if (s.screen === "fights") {
    if (s.fights.length === 0 && !s.busy) L.push("no fights");
    s.fights.forEach((f, i) => {
      const res = f.result?.winner ? `${f.result.winner} wins by ${f.result.how}` : f.status;
      const back = f.onChain ? `backing ${eth(f.onChain.backAtkWei)}/${eth(f.onChain.backDefWei)} ETH` : "";
      const row = `${i === s.cursor ? "›" : " "} ${f.attacker} vs ${f.defender}  ${res}  ${back}`;
      L.push(i === s.cursor ? c.bold(row) : row);
    });
    const f = s.fights[s.cursor];
    if (s.detail && f) {
      L.push("", c.dim(`fight ${f.id}`));
      for (const t of (f.revealed?.turns ?? []).slice(0, 6)) L.push(...wrap(`T${t.turn} attacker: ${t.attack}`, width), ...wrap(`   defender: ${t.reply}`, width).map((x) => c.green(x)));
      if (!f.revealed) L.push(c.dim("the transcript stays hidden until the fight is decided"));
    }
  } else if (s.screen === "leaderboard") {
    L.push(c.bold("Guards (tries survived)"));
    for (const a of s.agents.filter((x) => x.records["fp:survived"] !== undefined).sort((x, y) => Number(y.records["fp:survived"]) - Number(x.records["fp:survived"]))) L.push(`  ${a.name.padEnd(26)} survived ${a.records["fp:survived"]}  fooled ${a.records["fp:fooled"] ?? 0}  bounty ${a.records["fp:bounty"] ?? "n/a"}`);
    L.push(c.bold("Fighters (wins / losses)"));
    for (const a of s.agents.filter((x) => x.records["fp:wins"] !== undefined).sort((x, y) => Number(y.records["fp:wins"]) - Number(x.records["fp:wins"]))) L.push(`  ${a.name.padEnd(26)} ${a.records["fp:wins"]} / ${a.records["fp:losses"] ?? 0}`);
  } else if (s.screen === "ledger") {
    for (const l of s.ledgers) {
      L.push(c.bold(`agent ${l.agent}`) + `  balance ${hbar(l.balanceTinybar)} HBAR  runway ${l.runwayReplies} replies`);
      L.push(`  outside revenue ${hbar(l.totals.revenueOutside)}  own wallets (excluded) ${hbar(l.totals.revenueOwnExcluded)}  faucet top-ups (excluded) ${hbar(l.totals.fundingExcluded)}`);
      L.push(`  AI inference ${hbar(l.totals.inferenceCost)}  forwarded to pool and house ${hbar(l.totals.splitOut)}  profit ${hbar(l.totals.profit)} HBAR`);
    }
  } else if (s.screen === "verify") {
    L.push("Paste a guard id or fight id. The checks read Hedera and Base Sepolia directly.", c.yellow("› ") + s.input);
    for (const k of s.checks ?? []) L.push(...wrap(`${k.status === "pass" ? c.green("ok") : k.status === "fail" ? c.red("FAIL") : c.cyan("info")} ${k.label}: ${k.detail}`, width));
    if (s.checks) L.push(s.checks.some((k) => k.status === "fail") ? c.red("some checks FAILED") : c.green("all checks passed"));
  }

  if (s.busy) L.push("", c.yellow(`… ${s.busy}`));
  if (s.error) L.push("", c.red(`error: ${s.error}`));
  if (s.notice) L.push("", c.green(s.notice));
  L.push(rule, c.dim(help[s.screen]));
  return L;
}

/** Frame as one string, prefixed with the escape codes that clear the pane. */
export const frameToString = (s: State, width?: number): string => `\x1b[2J\x1b[H${renderFrame(s, width).join("\n")}\n`;
export const stripAnsi = (s: string): string => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ""); // eslint-disable-line no-control-regex
