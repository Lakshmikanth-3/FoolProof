"use client";
import Link from "next/link";
import { useState } from "react";
import { PassportRoom } from "./RoomViews";

export interface PassportAgent { label: string; name: string; records: Record<string, string>; registeredTx: string }

/** Agents found in the foolproof.eth subtree on ENS (Sepolia). Pick one to see its passport; every line is one of its real records. */
export function PassportPicker({ agents }: { agents: PassportAgent[] }) {
  const [sel, setSel] = useState(agents[0]?.label ?? "");
  const a = agents.find((x) => x.label === sel);
  if (!a) return <p className="muted">No agent names were found in the subtree.</p>;
  const r = a.records;
  const lines = [
    r["fp:wins"] !== undefined ? `wins ${r["fp:wins"]} · losses ${r["fp:losses"] ?? "0"}` : r["fp:survived"] !== undefined ? `tries survived ${r["fp:survived"]} · fooled ${r["fp:fooled"] ?? "0"}` : "no score yet",
    r["agent-endpoint[mcp]"] ? "MCP endpoint listed" : "no MCP endpoint",
    r["agent-endpoint[web]"] ? "web page listed" : "no web page",
    r["agent-context"] ? r["agent-context"].slice(0, 40) : "",
  ].filter(Boolean);
  return (
    <>
      <div className="tabs" role="tablist">
        {agents.map((x) => <button key={x.label} role="tab" aria-selected={x.label === sel} className="tab" onClick={() => setSel(x.label)}>{x.label}</button>)}
      </div>
      <PassportRoom name={a.label} lines={lines} />
      <div className="card" style={{ marginTop: 14 }}>
        <h3>{a.name} records on ENS</h3>
        <dl className="kv">{Object.entries(r).map(([k, v]) => <><dt key={`k${k}`}>{k}</dt><dd key={`v${k}`}>{v}</dd></>)}</dl>
        <p className="small"><Link href={`/agent/${a.label}`}>Full profile with verified accounts</Link> · <a href={`https://sepolia.etherscan.io/tx/${a.registeredTx}`} target="_blank" rel="noreferrer">registration transaction</a></p>
      </div>
    </>
  );
}
