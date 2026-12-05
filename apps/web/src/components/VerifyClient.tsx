"use client";
import { Check as CheckIcon, Info, X } from "lucide-react";
import { useState } from "react";
import { LabRoom } from "./RoomViews";
import { play as sfx } from "@/lib/prefs";
import { getJson, type Rules } from "@/lib/api";
import { realIO } from "@/lib/io";
import { idKind, verifyFight, verifyGuard, type Check } from "@/lib/verify";

export function VerifyClient({ initialId }: { initialId: string }) {
  const [id, setId] = useState(initialId);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    const kind = idKind(id);
    setChecks(null);
    setError(null);
    if (!kind) {
      setError("Enter a guard id (g- and 12 hex digits) or a fight id (0x and 64 hex digits).");
      return;
    }
    setBusy(true);
    try {
      const rules = await getJson<Rules>("/rules", 0);
      const io = realIO(rules.contracts);
      const result = kind === "guard" ? await verifyGuard(id.trim(), io) : await verifyFight(id.trim(), io);
      setChecks(result);
      sfx(result.some((c) => c.status === "fail") ? "block" : "verify");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const failed = checks?.filter((c) => c.status === "fail").length ?? 0;
  const labStatus = busy ? "checking" : checks ? (checks.some((c) => c.status === "fail") ? "fail" : "pass") : "idle";
  return (
    <>
      <LabRoom status={labStatus} />
      <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
        <input className="txt" aria-label="guard or fight id" placeholder="guard id (g-…) or fight id (0x…)" value={id} onChange={(e) => setId(e.target.value)} onKeyDown={(e) => e.key === "Enter" && run()} />
        <button className="btn" onClick={run} disabled={busy}>{busy ? "Checking…" : "Verify"}</button>
      </div>
      {error && <div className="err" role="alert" style={{ marginTop: 14 }}>{error}</div>}
      {checks && (
        <div className="card" style={{ marginTop: 16 }} data-testid="verify-result">
          <h3>{failed === 0 ? "All checks passed" : `${failed} check(s) FAILED`}</h3>
          {checks.map((c) => (
            <div className={`check ${c.status}`} key={c.id}>
              <div className="ic">{c.status === "pass" ? <CheckIcon size={18} aria-label="pass" /> : c.status === "fail" ? <X size={18} aria-label="fail" /> : <Info size={18} aria-label="info" />}</div>
              <div><div>{c.link ? <a href={c.link} target="_blank" rel="noreferrer">{c.label}</a> : c.label}</div><div className="d">{c.detail}</div></div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
