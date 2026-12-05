# Remove Game 2: refunds and settlements (Base Sepolia)

Every user fund still held by the 1v1 arena and the team arena, paid back with the contracts' existing functions. No contract was changed or redeployed.

## Before
- 1v1 arena `0x047a6c0eb09d0413224e1f43bd949aa92dbf7499`: balance 0.0005 ETH, house 0.0003 ETH, **user funds 0.0002 ETH** (fight 0x7392f1b1: one backer on the losing side, owed a full refund)
- team arena `0xdd44d2420fdaf098f7badf273686712aea0ff339`: balance 0.00042 ETH, house 0.00002 ETH, **user funds 0.0004 ETH** (war 2 0xf9eab7ec: 8 stakes of 0.00005 ETH)
- Every other fight and war: already paid out (claims and refunds found in the contract events on Blockscout).

## 1v1 arena: fight 0x7392f1b1 (2026-12-05T18:43:46.275Z)
Only one backer, on the losing side (attacker). The contract refunds the whole amount when the winning side has no backing.
- claimBacking by spectator B (our test wallet 0xF053…B422), 0.0002 ETH: https://sepolia.basescan.org/tx/0x5ac5a4c1022b8e80e545e80fc61661cef3cfb5e22fba8f368d33572d5aecfedc
- 1v1 arena after `0x047a6c0eb09d0413224e1f43bd949aa92dbf7499`: balance 0.0003 ETH, house 0.0003 ETH, **user funds 0 ETH**
