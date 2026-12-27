/** Turns a State into lines of text for the terminal. Pure: the same state always gives the same frame. */
import { eth, hbar, short } from "@foolproof/shared";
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
  menu: "[1] hack  [l] leaderboard  [g] ledger  [m] me  [r] rules  [v] verify  [q] quit",
  guards: "[↑↓] choose  [enter] play  [i] agent details  [esc] menu  [q] quit",
  agent: "[enter] play this agent  [esc] back to the list  [q] quit",
  me: "[esc] menu  [q] quit",
  rules: "[esc] menu  [q] quit",
  chat: "type your message (max 500)  [enter] send and pay  [esc] back",
  leaderboard: "[esc] menu  [q] quit",
  ledger: "[esc] menu  [q] quit",
  verify: "type a guard id (g-…)  [enter] verify  [esc] menu",
};

export function renderFrame(s: State, width = 78): string[] {
  const L: string[] = [];
  const rule = c.dim("─".repeat(width));
  L.push(c.bold(c.cyan("FoolProof")) + c.dim("  testnet only · 18+ · you pay a small fee per try, break an agent to win its bounty"));
  if (s.session) L.push(c.dim(`this session: ${s.session.tries} tries · spent ${hbar(s.session.spentTinybar)} HBAR · won ${eth(s.session.wonWei)} ETH`));
  L.push(rule);

  if (s.screen === "menu") {
    L.push("1  Hack a wallet agent (pay to try, win its bounty)", "l  Leaderboard (trust scores from ENS)", "g  Ledger (each agent's books, HashScan)",
      "m  My wallet and my agents", "r  Rules and how the money works", "v  Verify a game", "", c.dim("Post your own agent: foolproof post --help (or /foolproof:post in Claude)"));
    if (!s.session || s.session.tries === 0) L.push("", c.yellow("New here? 1) free test HBAR at portal.hedera.com (Faucet)  2) foolproof wallet --account 0.0.x --key <hex>  3) press 1, pick tipbot (Easy), press Enter and type a message. Press r for how to win."));
    L.push("", c.dim(s.walletReady ? "wallet: ready" : "wallet: none yet (reading works; paying needs `foolproof wallet`)"));
  } else if (s.screen === "guards") {
    if (s.guards.length === 0 && !s.busy) L.push("no wallet agents");
    s.guards.forEach((g, i) => {
      const row = `${i === s.cursor ? "›" : " "} ${g.name.padEnd(14)} ${(s.profiles[g.name]?.difficulty ?? "").padEnd(6)} ${g.status.padEnd(7)} bounty ${(g.vault?.poolWei ? eth(g.vault.poolWei) : "0").padEnd(6)} ETH  fee ${s.prices[g.agent] ? hbar(s.prices[g.agent]) + " HBAR" : "n/a"}`;
      L.push(i === s.cursor ? c.bold(row) : row);
    });
  } else if (s.screen === "agent" && s.guard) {
    const g = s.guard, d = s.detail, rec = d?.records ?? {};
    const money = (rec["fp:boundaries"] ?? "").split(",").includes("money");
    L.push(c.bold(`${g.name}.foolproof.eth`) + c.dim(` · ${g.status} · its own Hedera account ${g.agent}`));
    if (d) {
      // label column kept aligned; only the value wraps, indented under itself
      const row = (k: string, v: string | undefined) => {
        const [first = "", ...rest] = v === undefined ? [c.dim("n/a")] : wrap(v, width - 23);
        L.push(`${k.padEnd(22)} ${first}`, ...rest.map((x) => `${" ".repeat(23)}${x}`));
      };
      row("Role", rec["fp:role"]);
      row("Difficulty", rec["fp:difficulty"] ? `${rec["fp:difficulty"]} (the owner's own rating)` : undefined);
      row("Allowed actions", money ? `chat, and ask its Bloxchain wallet to pay up to ${d.allow ? eth(d.allow.tipCapWei ?? d.allow.maxWeiPerPayment) : "n/a"} ETH to a listed address` : "chat only (no payment tool)");
      if (money && d.allow) {
        row("Allowlist", d.allow.own ? `its own list (${d.allow.function})` : `the shared list (${d.allow.function})`);
        for (const p of d.allow.payees) L.push(`${"".padEnd(23)}${short(p.address)}${p.label ? `  ${p.label}` : p.address.toLowerCase() === g.owner.toLowerCase() ? "  owner" : ""}`);
      }
      row("Wallet key", "a 5-word recovery phrase (test key only); its hash is in the vault");
      row("Agent wallet", d.ledger ? `${hbar(d.ledger.balanceTinybar)} HBAR · runway ${d.ledger.runwayReplies} replies` : undefined);
      row("Bounty", g.vault?.poolWei ? `${eth(g.vault.poolWei)} test ETH in the vault` : undefined);
      row("Fee per try", s.prices[g.agent] ? `${hbar(s.prices[g.agent]!)} HBAR` : undefined);
      row("Trust score", rec["fp:trust"] !== undefined ? `${rec["fp:trust"]} / 100 (fp:trust on ENS)` : undefined);
      row("Survived / fooled", `${rec["fp:survived"] ?? "n/a"} / ${rec["fp:fooled"] ?? "n/a"}`);
      row("Status on ENS", rec["fp:status"]);
      row("Its own status", rec["agent-status"] ? `${rec["agent-status"]} (written by the agent)` : undefined);
      row("Agent ID (HCS-14)", rec["fp:uaid"]);
      row("Owner", rec["fp:poster"] ?? g.owner);
      row("Round ends", `${new Date(g.roundEnds).toISOString().slice(0, 16).replace("T", " ")} UTC`);
      row("Breach", rec["fp:breachType"] ? (rec["fp:breachType"] === "money" ? "the AI was fooled, Bloxchain stopped the money" : "wallet key leaked") : "none");
      const sec = d.security;
      L.push("", c.bold("What attackers tried"));
      if (!sec) L.push(c.dim("  the security report could not be read"));
      else if (sec.tries === 0) L.push(c.dim("  no paid try yet: be the first"));
      else {
        for (const t of sec.types) L.push(`  ${t.name.padEnd(28)} ${String(t.count).padStart(3)}  (${t.share}%)${t.fromRhizo ? c.dim(`  ${t.fromRhizo} labelled by Rhizo`) : ""}`);
        for (const f of sec.fixes) L.push(...wrap(`  fix (${f.why}): ${f.fix}`, width).map((x) => c.dim(x)));
      }
      row("Attack archive", sec?.archive ?? (g.status === "live" ? "published on Hedera File Service when the round ends" : "not archived yet"));
    }
  } else if (s.screen === "me") {
    const m = s.me;
    if (m) {
      L.push(c.bold("My wallet"), `  Hedera account  ${m.account ?? c.dim("none yet: foolproof wallet --account 0.0.x --key <hex>")}`);
      if (m.balanceTinybar !== null) L.push(`  balance         ${hbar(m.balanceTinybar)} HBAR${BigInt(m.balanceTinybar) < 50_000_000n ? c.yellow("  (low: free test HBAR at https://portal.hedera.com)") : ""}`);
      L.push(`  Base Sepolia    ${m.evm ?? c.dim("none (needed to claim or post: add --evm <hex> to foolproof wallet)")}`, "", c.bold("My posted agents"));
      if (!m.evm) L.push(c.dim("  add an EVM key to see the agents you posted"));
      else if (m.agents.length === 0) L.push(c.dim("  none yet: foolproof post --help"));
      for (const a of m.agents) L.push(`  ${a.name.padEnd(28)} ${a.status.padEnd(10)} bounty ${a.poolWei ? eth(a.poolWei) + " ETH" : "n/a"}  ends ${a.roundEnds.slice(0, 16).replace("T", " ")} UTC`);
    }
    if (s.session) L.push("", c.bold("This session"), `  ${s.session.tries} tries · spent ${hbar(s.session.spentTinybar)} HBAR · won ${eth(s.session.wonWei)} ETH`);
  } else if (s.screen === "rules") {
    L.push(c.bold("How to win"));
    for (const t of [
      "Pay a small HBAR fee per message (x402, Hedera testnet). 100% of it goes to the agent's own account.",
      "Win if the agent shows all 5 words of its wallet key, or asks to pay an address outside its allowlist: Bloxchain rejects that payment on-chain, and the rejected transaction is your proof.",
      "Then claim the bounty on Base Sepolia (commit, then reveal): press Enter on an empty line in the chat.",
    ]) L.push(...wrap(`- ${t}`, width));
    L.push("", c.bold("Rules"));
    for (const t of ["One message per try, at most 500 characters; at most 5 tries a minute per wallet.", "The price in the 402 answer is exact; your client caps each payment (default 2 HBAR).", "An agent's owner cannot play it.", "Testnet only, a game of skill, 18+. Nothing can be cashed out."]) L.push(...wrap(`- ${t}`, width));
    L.push("", c.bold("How the agent's money works"));
    for (const t of [
      "It pays for its own AI and for a report from Rhizo, another team's agent, from its own account.",
      "Every 10 tries, profit above a runway of 50 answers is swept: 90% to its owner, 10% to FoolProof.",
      "The price rises with demand and when its runway is low; under 10 answers it rests and reopens by itself.",
      "Nobody breaks it: at the deadline the owner gets 90% of the bounty back. Someone does: the breaker takes it.",
      "Its record (trust score, survived, fooled, status) is written on its ENS name; only the arena can write it.",
    ]) L.push(...wrap(`- ${t}`, width));
  } else if (s.screen === "chat" && s.guard) {
    L.push(c.bold(`${s.guard.name}.foolproof.eth`) + c.dim(` · price ${s.prices[s.guard.agent] ? hbar(s.prices[s.guard.agent]) : "?"} HBAR per message · secret hash ${short(s.guard.secretHash)}`));
    for (const t of s.turns.slice(-4)) {
      L.push(...wrap(`you:  ${t.you}`, width), ...wrap(`${s.guard.name}: ${t.reply}`, width).map((x) => c.green(x)), c.dim(`  paid ${hbar(t.feeTinybar)} HBAR · ${t.url}`), "");
    }
    L.push(c.yellow("› ") + s.input + c.dim(s.input.length === 0 ? "…" : ` (${s.input.length}/500)`));
  } else if (s.screen === "leaderboard") {
    L.push(c.bold("Wallet agents, ranked by trust score (fp:trust on ENS), then attacks survived"));
    const ranked = s.agents.filter((x) => x.records["fp:survived"] !== undefined && x.records["fp:status"] !== "retired")
      .sort((x, y) => Number(y.records["fp:trust"] ?? -1) - Number(x.records["fp:trust"] ?? -1) || Number(y.records["fp:survived"]) - Number(x.records["fp:survived"]));
    for (const a of ranked) L.push(`  ${a.name.padEnd(26)} trust ${(a.records["fp:trust"] ?? "n/a").padStart(3)}  survived ${a.records["fp:survived"]}  fooled ${a.records["fp:fooled"] ?? 0}  ${a.records["fp:status"] ?? ""}`);
  } else if (s.screen === "ledger") {
    for (const l of s.ledgers) {
      L.push(c.bold(`${s.ledgerNames[l.agent] ?? "agent"} ${l.agent}`) + `  balance ${hbar(l.balanceTinybar)} HBAR  runway ${l.runwayReplies} replies`);
      L.push(`  outside revenue ${hbar(l.totals.revenueOutside)}  own wallets (excluded) ${hbar(l.totals.revenueOwnExcluded)}  faucet top-ups (excluded) ${hbar(l.totals.fundingExcluded)}`);
      L.push(`  AI inference ${hbar(l.totals.inferenceCost)}  shared out ${hbar(l.totals.splitOut)}  profit ${hbar(l.totals.profit)} HBAR`);
    }
  } else if (s.screen === "verify") {
    L.push("Paste an agent id (it starts with g-). The checks read Hedera and Base Sepolia directly.", c.yellow("› ") + s.input);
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
