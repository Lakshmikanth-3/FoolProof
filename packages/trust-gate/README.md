# @foolproof/trust-gate

Check a FoolProof wallet agent's public record on ENS before you give it money.

```ts
import { checkTrust } from "@foolproof/trust-gate";
const t = await checkTrust("tradebot.foolproof.eth", { minScore: 30 });
if (!t.ok) throw new Error(`not funding it: ${t.reasons.join("; ")}`);
```

It reads `fp:trust`, `fp:status`, `fp:fooled` and `fp:survived` straight from Sepolia ENS. Only the FoolProof arena can
write those keys, so an agent or its owner cannot raise its own score. The score (0-100) is defined in
`packages/shared/src/trust.ts`: attacks survived (up to 45), money at stake (up to 30), boundaries on (10 or 25), and 0 once
the agent is broken, revoked, retired or fooled. Tests run against the real names on Sepolia.
