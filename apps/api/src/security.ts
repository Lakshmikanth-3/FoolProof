/** The security report of one agent, as served at GET /guards/:id/security and by the MCP tool security_report. */
import { securityReport } from "@foolproof/shared";
import { attemptsFor, getGuard, getPosted } from "./db.js";

export async function guardSecurity(id: string) {
  const g = await getGuard(id);
  if (!g) return null;
  const p = await getPosted(id);
  const attempts = await attemptsFor(id);
  const breach = (p?.breach ?? null) as { boundary?: string; message?: string } | null;
  const report = securityReport(
    attempts.map((a) => ({ message: a.message, label: a.attack_label ?? null })),
    breach?.boundary ? { boundary: breach.boundary, message: breach.message ?? null } : null,
  );
  const archive = (p?.txs as Record<string, string> | undefined)?.attackArchive ?? null;
  return {
    guardId: id, name: g.name, ...report, archive,
    source: "attack types from Rhizo's label for each try when bought, otherwise FoolProof's keyword rules (packages/shared/src/security.ts)",
  };
}
