# ENS spike proof: ENSv2 Enhanced Access Control on Sepolia (2026-12-03)

**Result: passed.** Every line below links to a real Sepolia transaction.
- Script: [scripts/ens-spike.ts](../../scripts/ens-spike.ts)
- Raw run log: [ens-spike-run.txt](ens-spike-run.txt)
- State file: [ens-spike.json](ens-spike.json)

## Actors
| Role | Address |
|---|---|
| Owner of foolproof.eth | [0xB879Eb9061D48f7B0e14155dB18d39bd1430d6F8](https://sepolia.etherscan.io/address/0xB879Eb9061D48f7B0e14155dB18d39bd1430d6F8) |
| Arena | [0x9154aeA34f363307A2D17700BE6f9C612dCc9469](https://sepolia.etherscan.io/address/0x9154aeA34f363307A2D17700BE6f9C612dCc9469) |

## Contracts
| Contract | Address |
|---|---|
| foolproof.eth registration (ENSv2 ETHRegistry, by the owner) | [tx 0xedd49e5d…](https://sepolia.etherscan.io/tx/0xedd49e5d034b9035718c506d312fd8b3fba082e1d9d7f20f00a0c99fa6894280) |
| Our UserRegistry (subtree of foolproof.eth) | [0x7a68ED241791700a85164aAd7a531D530B044d28](https://sepolia.etherscan.io/address/0x7a68ED241791700a85164aAd7a531D530B044d28) |
| PermissionedResolver for spike.foolproof.eth | [0xc7c582FA9fCde4e571d96977dd83cd08149B5e5d](https://sepolia.etherscan.io/address/0xc7c582FA9fCde4e571d96977dd83cd08149B5e5d) |

## Steps
| # | Action | Signer | Expected | Result |
|---|---|---|---|---|
| 1 | Deploy UserRegistry (arena: REGISTRAR + UNREGISTER) | arena | ok | ✅ [tx](https://sepolia.etherscan.io/tx/0xc0ba1e27dc29602409252226c2816a38baa4132b1e4f388d86c62d4a4bdd5863) |
| 2 | `ETHRegistry.setSubregistry(foolproof, UserRegistry)` | owner | ok | ✅ [tx](https://sepolia.etherscan.io/tx/0x2f8d79074c1bb72066ce6d34e57b2b5d7746c3d2073d57f4e6e37a6e02e087ab) |
| 3 | Deploy agent PermissionedResolver (arena: SET_TEXT_ADMIN only; no one has root write) | arena | ok | ✅ [tx](https://sepolia.etherscan.io/tx/0x9aa29ce17cceceab4c06d8443f21fc979ed1942fecea5688f47cf2170c39b68f) |
| 4 | Register `spike.foolproof.eth` (owner gets no token roles) | arena | ok | ✅ [tx](https://sepolia.etherscan.io/tx/0x1de6dfa2f1b3589814e5cc30c5872d32ca80dbe2d01b519e5fd6d5d6187a2b8b) |
| 5a | `grantSetterRoles(setText(.., "fp:survived"), arena)` | arena | ok | ✅ [tx](https://sepolia.etherscan.io/tx/0xfb978d46ce2af9bd8b76feb6a2570771a2a114906c090a564b6306db7cf35a7c) |
| 5b | `grantSetterRoles(setText(.., "description"), owner)` | arena | ok | ✅ [tx](https://sepolia.etherscan.io/tx/0x3d8302d04e82fe999f1ac4652cd6e1a2a1c0cb52de8c31ae0434f5e92e164387) |
| 6a | Arena writes `fp:survived = 0` | arena | ok | ✅ [tx](https://sepolia.etherscan.io/tx/0xfd72056803db647c34bd7ba1dc5dbd0cad9db8559b410f8ea1c32162b30ec249) |
| 6b | Owner writes `description` | owner | ok | ✅ [tx](https://sepolia.etherscan.io/tx/0x91788222efe47a117ffeba5c58606896d1b1bf1b7ed77933816180272d1ab316) |
| 6c | **Owner writes `fp:survived = 999`** | owner | **revert** | ❌ rejected on-chain [tx](https://sepolia.etherscan.io/tx/0xa599b160b4ff1d3654da0e76752ca6e7f43ab34a160c1870130cc1eebfb6dc4e) |
| 6d | **Arena writes `description`** | arena | **revert** | ❌ rejected on-chain [tx](https://sepolia.etherscan.io/tx/0x68dab8d230503053ce2cd1d761cbf9942fac860a384456d38e3478da35fdb851) |
| 7 | Resolve through UniversalResolver `0xeEeE…EeEe` | read | fp:survived="0" | ✅ `fp:survived="0"`, `description="FoolProof ENS spike agent"` |
| 8 | Discovery: Blockscout lists UserRegistry events, then Alchemy re-checks each one in its node receipt | read | finds spike | ✅ `[spike.foolproof.eth]` |

## Why the rejections count
- Both reverts used 33,688 of 300,000 gas, so neither ran out of gas.
- Replaying 6c returns `EACUnauthorizedAccountRoles(resource, roles=0x10, account=0xb879…)`, selector `0x4b27a133`.
  - `resource` = `0xb2f6fe73…49d8` = `keccak256("fp:survived")`.
  - `0x10` = ROLE_SET_TEXT.
- So ENSv2's per-key access control blocked the owner from writing the arena's key.

## How a judge reproduces this
1. Open each link above on Sepolia Etherscan.
2. To re-run on a new label: put `SEPOLIA_RPC_URL`, `ENS_OWNER_PRIVATE_KEY` and `ENS_ARENA_PRIVATE_KEY` in `.env`, then run `ENS_SPIKE_LABEL=<new> npx tsx scripts/ens-spike.ts`.
   - First delete `proofs/phase-0/ens-spike.json`, or the script treats the old steps as already done.
   - The owner key must own foolproof.eth.

## Limits
- The `fp:` keys must be granted one by one; ENSv2 has no prefix wildcard. Phase 4 grants the fixed list.
- The arena holds SET_TEXT_ADMIN on each agent's resolver, so it is the governance authority for records.
- The ENS app's intent account (`0x94a0…0F14`) holds root roles on foolproof.eth's *own* resolver `0x4492…d185`, but none on agent resolvers.
