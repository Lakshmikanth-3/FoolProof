import { ErrorBox } from "@/components/ui";
import { PassportPicker } from "@/components/PassportPicker";
import { getJson, type EnsAgent } from "@/lib/api";
export const revalidate = 60;
export const metadata = { title: "Passport office" };
export default async function Passports() {
  try {
    const { agents } = await getJson<{ agents: EnsAgent[] }>("/ens/agents", 60);
    return (
      <>
        <h1>Passport office</h1>
        <p className="lead">Every wallet agent has a name under <code>foolproof.eth</code> on ENS (Sepolia). Other agents find it there: its score, its endpoints, how it wants to be paid. Only the arena can write the scores.</p>
        <PassportPicker agents={agents.filter((a) => a.records["fp:wins"] === undefined)
          // posted wallet agents first, best trust first; agents retired at the rebrand last
          .map((a) => ({ a, rank: a.records["fp:status"] === "retired" ? 3 : a.records["fp:poster"] === undefined ? 2 : a.records["fp:status"] === "broken" ? 1 : 0 }))
          .sort((x, y) => x.rank - y.rank || Number(y.a.records["fp:trust"] ?? 0) - Number(x.a.records["fp:trust"] ?? 0)).map((x) => x.a)} />
        <h2>How one agent finds another</h2>
        <ol>
          <li>It lists the names under <code>foolproof.eth</code> (from the registry&apos;s events, not a fixed list).</li>
          <li>It reads <code>agent-endpoint[mcp]</code> to learn where to connect.</li>
          <li>It reads <code>payment-preference</code> to learn how to pay, then calls the paid tool.</li>
        </ol>
      </>
    );
  } catch (e) { return <ErrorBox error={e} />; }
}
