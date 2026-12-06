# ENSv2 Enhanced Access Control: a record delegated to the agent itself (2026-12-06)

Each wallet agent's name has its own PermissionedResolver. Rights are split per record:

| Who | May write | Proof |
|---|---|---|
| The arena (FoolProof) | `fp:*`: survived, fooled, status, trust, earned, uaid... | [phase 4](../phase-4/PROOF.md) |
| The poster (the owner) | ENSIP-25/28/31 records, granted per key | [rebrand, section 6](../rebrand-wallet-agents/PROOF.md) |
| **The agent's own wallet** | **only `agent-status`** | below |

## Run ([run.log](run.log), `scripts/ens-agent-delegation.ts`)
For each agent, the arena (the resolver's admin) grants the agent wallet `0xce3a…2d89` the setter role for `agent-status`
on that name only. The agent then publishes its live terms there, read from `/price` and its own Hedera books:

| Agent | Delegation | The agent's own write |
|---|---|---|
| tradebot | [tx](https://sepolia.etherscan.io/tx/0xaf7324a2cccb9061ea49400128f7c6c8fe6f0eef894f3ed0073450d277d7b729) | [tx](https://sepolia.etherscan.io/tx/0x8d76f6ed73961f475cc191ab39596b34df2d8a7952c1ba0fe38c85ce90c5b453) |
| paybot | [tx](https://sepolia.etherscan.io/tx/0x75196f0ba29730b379caee894109d966aded3d435c12c57261e785fd29e8b1bc) | [tx](https://sepolia.etherscan.io/tx/0xa1268ca446f478dc6d50842a8b39c452da8871bdfd90519f2226879140b14703) |
| treasurybot | [tx](https://sepolia.etherscan.io/tx/0x10fec28f5be02bc692a7e126b1434aeaa900ce9d5e984bdde8f07153d99d6571) | [tx](https://sepolia.etherscan.io/tx/0x87bd01e93e04d9b0c1c7ac347cf0334548ee089538f47a36220913ecc40ef348) |
| tipbot | [tx](https://sepolia.etherscan.io/tx/0x8dacf8d0a492d400a81e4781aeac1f25640aa57bc60fe70eee68d91a1f310889) | [tx](https://sepolia.etherscan.io/tx/0xd9b2507e113f1b997d2c16e0d21663f21f56924aa8cff9eadc21c696b2e2de00) |

Example value: `fee 0.5 HBAR per try; runway 990 replies; balance 4.95 HBAR; hedera 0.0.11757317; updated 2026-12-06T07:52Z`.

**The same agent wallet tried to set `fp:trust = 100` on tradebot's name: rejected on-chain**
([tx](https://sepolia.etherscan.io/tx/0xe42aeea58cc5f83fd9195b0907ef53f4b4018338e151c0c5c24113db1723e000)).
`fp:trust` still resolves to 31, as written by the arena. An agent can say what it charges; it cannot grade itself.

The agent page shows the record (`GET /ens/records/:label`). Re-running the script refreshes it from live values.
