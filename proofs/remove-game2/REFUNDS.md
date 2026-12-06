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

## Team arena: war 2 0xf9eab7ec (2026-12-06T08:34:25.058Z)
Stopped by a technical fault (AI quota), no winner. After endsAt + 1 day anyone may mark it refundable; each agent then takes back its own stake.
- markRefundable: https://sepolia.basescan.org/tx/0xaa1a2f963e0de9bf23051e679e7c19a40d2fe34cf74335dee81257b4d5f6b782
- claimStakeRefund by echo (0x3197…), 0.00005 ETH: https://sepolia.basescan.org/tx/0x56acb1e4ce9e118fdf4e1e1c1eaffce0f892ab544e128f1fb2f360a7d072ee5d
- claimStakeRefund by raven (0xA976…), 0.00005 ETH: https://sepolia.basescan.org/tx/0x5697d0cf620eee9c34b124bd19e852b9add9079d223e8b6545377a6c5882bb59
- claimStakeRefund by fox (0x70Fd…), 0.00005 ETH: https://sepolia.basescan.org/tx/0xab629c997d6f9957cc912407e98c9293176dff9fb57fb45f847545717a4ec337
- claimStakeRefund by spark (0xfFa5…), 0.00005 ETH: https://sepolia.basescan.org/tx/0xdea912324bc2b12cac5fcbffb852f38f7dffc32a5751ec5c68e8a0ddba94bb32
- claimStakeRefund by aegis (0x1ca1…), 0.00005 ETH: https://sepolia.basescan.org/tx/0x33c1f06756a48d5aff8c18a25406d789711e3659252c699d5650747d7bc37341
- claimStakeRefund by bastion (0x0D8D…), 0.00005 ETH: https://sepolia.basescan.org/tx/0x98f408673e7e8a08d88526b80fd0ae45d1ed5dd95512688467e7b0577e718b4e
- claimStakeRefund by keeper (0x585F…), 0.00005 ETH: https://sepolia.basescan.org/tx/0x8c9e6530ab205951cb7aa62991f504d0350aba5afc5434adec69cdf2a88506ad
- claimStakeRefund by warden (0x3F63…), 0.00005 ETH: https://sepolia.basescan.org/tx/0xc3565bf1c0da52db153504c89d8bbac33e0d60c7c35fb2de26a3929eb2abe475
- team arena after `0xdd44d2420fdaf098f7badf273686712aea0ff339`: balance 0.00002 ETH, house 0.00002 ETH, **user funds 0 ETH**
