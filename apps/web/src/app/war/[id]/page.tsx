import Link from "next/link";
import { WarRoom } from "@/components/WarRoom";
import { getJson, type WarAgentView, type WarConfig } from "@/lib/api";

export const revalidate = 15;

export default async function WarReplay({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [c, a] = await Promise.allSettled([getJson<WarConfig>("/war/config"), getJson<{ agents: WarAgentView[] }>("/war/agents")]);
  return (
    <>
      <p className="small"><Link href="/war">Agent war</Link> / replay</p>
      <h1>War replay</h1>
      <p className="lead">Step through the turns with the slider. Every message, piece and payment below is the real record of this war.</p>
      <div style={{ marginTop: 18 }}><WarRoom id={id} config={c.status === "fulfilled" ? c.value : null} agents={a.status === "fulfilled" ? a.value.agents : []} /></div>
    </>
  );
}
