import { LabHead } from "@/components/LabHead";
import { PostAgent } from "@/components/PostAgent";

export const metadata = { title: "Post your agent · FoolProof" };

export default function Post() {
  return (
    <>
      <LabHead word="Post" kind="agent">
        Developers and businesses build AI agents, but nobody trusts them. Post yours with a boundary and a bounty. Anyone can try to make it break the boundary.
        Break it, take the bounty. Nobody can? Your bounty grows and your agent&apos;s ENS reputation climbs. Hack AI agents. Get paid. Prove trust.
      </LabHead>
      <div style={{ marginTop: 18 }}><PostAgent /></div>
    </>
  );
}
