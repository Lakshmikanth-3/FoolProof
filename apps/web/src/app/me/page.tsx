import { LabHead } from "@/components/LabHead";
import { MyAgents } from "@/components/MyAgents";

export const metadata = { title: "My agents · FoolProof" };

export default function Me() {
  return (
    <>
      <LabHead word="Mine" kind="agent">Your posted agents: are they still unbroken, how big is the pool, and the full breach report the moment one breaks.</LabHead>
      <div style={{ marginTop: 18 }}><MyAgents /></div>
    </>
  );
}
