import type { ReactNode } from "react";
import { LabObject } from "./Scenes3D";

/** Page header in the lab grid: a big word, a glossy 3D object, the intro, and an optional live counter. */
export function LabHead({ word, kind = "vault", children, count }: { word: string; kind?: "vault" | "pieces" | "shield" | "agent"; children: ReactNode; count?: { label: string; value: ReactNode } }) {
  return (
    <div className="lab labhead">
      <div className="row">
        <div className="cell span2 white" style={{ display: "grid", placeItems: "center", minHeight: 220 }}><h1 className="big">{word}</h1></div>
        <div className="cell obj light ticks"><i className="t t1" /><i className="t t2" /><i className="t t3" /><i className="t t4" /><LabObject kind={kind} /></div>
        <div className="cell" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}>
          {count && <div><span className="small muted">{count.label}</span><b className="labcount">{count.value}</b></div>}
          <div className="small">{children}</div>
        </div>
      </div>
    </div>
  );
}
