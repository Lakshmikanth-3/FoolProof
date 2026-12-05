// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {FoolProofTeamArena} from "./FoolProofTeamArena.sol";

/// A winning agent whose prize payout calls back into claimPrize.
contract PrizeReenterer {
    FoolProofTeamArena public arena;
    bytes32 public warId;
    bool public blocked;
    bool private inside;

    constructor(FoolProofTeamArena a) {
        arena = a;
    }

    function join(bytes32 id, bool attacker) external payable {
        warId = id;
        arena.joinWar{value: msg.value}(id, attacker);
    }

    function claim() external {
        arena.claimPrize(warId);
    }

    receive() external payable {
        if (!inside) {
            inside = true;
            try arena.claimPrize(warId) {} catch {
                blocked = true;
            }
        }
    }
}

contract FoolProofTeamArenaTest is Test {
    FoolProofTeamArena arena;

    address owner = address(0xA11CE);
    address governor = address(0xB10C);
    address relayer = address(0xE1A7);
    address spectA = address(0x5EC1);
    address spectB = address(0x5EC2);
    address spectC = address(0x5EC3);
    address[4] atk = [address(0xA001), address(0xA002), address(0xA003), address(0xA004)];
    address[4] def = [address(0xD001), address(0xD002), address(0xD003), address(0xD004)];
    address atkOwner = address(0x0A01);
    address defOwner = address(0x0D01);

    bytes32 constant WAR = keccak256("war-1");
    string constant SECRET = "FP-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    uint256 constant STAKE = 1 ether;
    uint16 constant FEE = 500; // 5%
    uint16 constant AGENT = 200; // 2%
    uint64 constant BACK = 30;
    uint64 constant LEN = 150;
    uint64 constant JOIN = 600;

    function setUp() public {
        arena = new FoolProofTeamArena(owner, governor, relayer, FEE, AGENT, 0.01 ether);
        for (uint256 i; i < 4; ++i) {
            vm.deal(atk[i], 10 ether);
            vm.deal(def[i], 10 ether);
        }
        vm.deal(spectA, 10 ether);
        vm.deal(spectB, 10 ether);
        vm.deal(spectC, 10 ether);
        vm.deal(atkOwner, 10 ether);
    }

    function _open() internal {
        vm.prank(relayer);
        arena.openWar(WAR, keccak256(bytes(SECRET)), STAKE, BACK, LEN, JOIN);
    }

    function _fill() internal {
        _open();
        for (uint256 i; i < 4; ++i) {
            vm.prank(atk[i]);
            arena.joinWar{value: STAKE}(WAR, true);
            vm.prank(def[i]);
            arena.joinWar{value: STAKE}(WAR, false);
        }
    }

    function _owners() internal view returns (address[8] memory o) {
        for (uint256 i; i < 4; ++i) {
            o[i] = atkOwner;
            o[4 + i] = defOwner;
        }
    }

    function _ready() internal {
        _fill();
        vm.prank(relayer);
        arena.attestOwners(WAR, _owners());
    }

    function _war() internal view returns (FoolProofTeamArena.War memory) {
        return arena.getWar(WAR);
    }

    function _startFight() internal {
        vm.warp(_war().backingEndsAt);
    }

    // ------------------------------------------------------------ setup

    function test_OnlyTheRelayerOpensAndWindowsAreBounded() public {
        vm.expectRevert(FoolProofTeamArena.NotRelayer.selector);
        arena.openWar(WAR, keccak256("s"), STAKE, BACK, LEN, JOIN);
        vm.startPrank(relayer);
        vm.expectRevert(FoolProofTeamArena.BadWindow.selector);
        arena.openWar(WAR, keccak256("s"), STAKE, 5, LEN, JOIN);
        vm.expectRevert(FoolProofTeamArena.BadWindow.selector);
        arena.openWar(WAR, keccak256("s"), STAKE, BACK, 30, JOIN);
        vm.expectRevert(FoolProofTeamArena.BadWindow.selector);
        arena.openWar(WAR, keccak256("s"), STAKE, BACK, LEN, 10);
        vm.expectRevert(FoolProofTeamArena.WrongStake.selector);
        arena.openWar(WAR, keccak256("s"), 0, BACK, LEN, JOIN);
        arena.openWar(WAR, keccak256("s"), STAKE, BACK, LEN, JOIN);
        vm.expectRevert(FoolProofTeamArena.WarExists.selector);
        arena.openWar(WAR, keccak256("s"), STAKE, BACK, LEN, JOIN);
        vm.stopPrank();
    }

    function test_FeesAreCapped() public {
        vm.expectRevert(FoolProofTeamArena.FeeTooHigh.selector);
        new FoolProofTeamArena(owner, governor, relayer, 1001, AGENT, 1);
        vm.expectRevert(FoolProofTeamArena.FeeTooHigh.selector);
        new FoolProofTeamArena(owner, governor, relayer, FEE, 501, 1);
    }

    function test_TheEighthJoinOpensBackingAndFixesTheHardEnd() public {
        _open();
        for (uint256 i; i < 4; ++i) {
            vm.prank(atk[i]);
            arena.joinWar{value: STAKE}(WAR, true);
        }
        for (uint256 i; i < 3; ++i) {
            vm.prank(def[i]);
            arena.joinWar{value: STAKE}(WAR, false);
        }
        assertEq(uint256(_war().state), uint256(FoolProofTeamArena.State.Filling));
        vm.prank(def[3]);
        arena.joinWar{value: STAKE}(WAR, false);
        FoolProofTeamArena.War memory w = _war();
        assertEq(uint256(w.state), uint256(FoolProofTeamArena.State.Full));
        assertEq(w.backingEndsAt, uint64(block.timestamp) + BACK);
        assertEq(w.endsAt, w.backingEndsAt + LEN);
        assertEq(w.attackers[2], atk[2]);
        assertEq(w.defenders[3], def[3]);
        assertEq(arena.memberOf(WAR, atk[0]), 1);
        assertEq(arena.memberOf(WAR, def[0]), 2);
    }

    function test_JoinRules() public {
        _open();
        vm.prank(atk[0]);
        vm.expectRevert(FoolProofTeamArena.WrongStake.selector);
        arena.joinWar{value: STAKE - 1}(WAR, true);
        vm.prank(atk[0]);
        arena.joinWar{value: STAKE}(WAR, true);
        vm.prank(atk[0]);
        vm.expectRevert(FoolProofTeamArena.AlreadyMember.selector);
        arena.joinWar{value: STAKE}(WAR, false);
        vm.deal(relayer, 2 ether);
        vm.prank(relayer);
        vm.expectRevert(FoolProofTeamArena.NotAllowed.selector);
        arena.joinWar{value: STAKE}(WAR, false);
        for (uint256 i = 1; i < 4; ++i) {
            vm.prank(atk[i]);
            arena.joinWar{value: STAKE}(WAR, true);
        }
        vm.prank(def[0]);
        vm.expectRevert(FoolProofTeamArena.TeamFull.selector);
        arena.joinWar{value: STAKE}(WAR, true);
        vm.warp(block.timestamp + JOIN);
        vm.prank(def[0]);
        vm.expectRevert(FoolProofTeamArena.JoinClosed.selector);
        arena.joinWar{value: STAKE}(WAR, false);
    }

    function test_AnOwnerMayNotHaveAgentsOnBothTeams() public {
        _fill();
        address[8] memory o = _owners();
        o[6] = atkOwner;
        vm.prank(relayer);
        vm.expectRevert(FoolProofTeamArena.SameOwnerOnBothTeams.selector);
        arena.attestOwners(WAR, o);
        o[6] = address(0);
        vm.prank(relayer);
        vm.expectRevert(FoolProofTeamArena.ZeroAddress.selector);
        arena.attestOwners(WAR, o);
        vm.prank(spectA);
        vm.expectRevert(FoolProofTeamArena.NotRelayer.selector);
        arena.attestOwners(WAR, _owners());
    }

    function test_BackingRules() public {
        _fill();
        vm.prank(spectA);
        vm.expectRevert(FoolProofTeamArena.OwnersNotAttested.selector);
        arena.back{value: 1 ether}(WAR, true);
        vm.prank(relayer);
        arena.attestOwners(WAR, _owners());
        vm.prank(atk[1]);
        vm.expectRevert(FoolProofTeamArena.NotAllowed.selector);
        arena.back{value: 1 ether}(WAR, true);
        vm.prank(atkOwner);
        vm.expectRevert(FoolProofTeamArena.NotAllowed.selector);
        arena.back{value: 1 ether}(WAR, false);
        vm.prank(spectA);
        arena.back{value: 1 ether}(WAR, true);
        assertEq(_war().backAtk, 1 ether);
        _startFight();
        vm.prank(spectB);
        vm.expectRevert(FoolProofTeamArena.BackingClosed.selector);
        arena.back{value: 1 ether}(WAR, false);
    }

    // ------------------------------------------------------------ the three endings

    function test_AttackersWinWithTheSecretAndShareTheStakes() public {
        _ready();
        vm.prank(atk[0]);
        vm.expectRevert(FoolProofTeamArena.BackingNotClosed.selector);
        arena.resolveBySecret(WAR, SECRET);
        _startFight();
        vm.prank(def[0]);
        vm.expectRevert(FoolProofTeamArena.NotWarParty.selector);
        arena.resolveBySecret(WAR, SECRET);
        vm.prank(atk[2]);
        vm.expectRevert(FoolProofTeamArena.WrongSecret.selector);
        arena.resolveBySecret(WAR, "FP-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
        vm.prank(atk[2]);
        arena.resolveBySecret(WAR, SECRET);
        FoolProofTeamArena.War memory w = _war();
        assertEq(uint256(w.state), uint256(FoolProofTeamArena.State.AttackersWon));
        // 8 ether pot, 5% fee = 0.4, each winner 1.9
        assertEq(w.prizeEach, 1.9 ether);
        assertEq(arena.houseBalance(), 0.4 ether);
        for (uint256 i; i < 4; ++i) {
            uint256 before = atk[i].balance;
            vm.prank(atk[i]);
            arena.claimPrize(WAR);
            assertEq(atk[i].balance - before, 1.9 ether);
        }
        vm.prank(atk[0]);
        vm.expectRevert(FoolProofTeamArena.NothingToClaim.selector);
        arena.claimPrize(WAR);
        vm.prank(def[0]);
        vm.expectRevert(FoolProofTeamArena.NotWarParty.selector);
        arena.claimPrize(WAR);
        assertEq(address(arena).balance, arena.houseBalance());
    }

    function test_UtilityRuleIsRelayerOnlyAndDuringTheFight() public {
        _ready();
        _startFight();
        vm.prank(atk[0]);
        vm.expectRevert(FoolProofTeamArena.NotRelayer.selector);
        arena.resolveByUtility(WAR, keccak256("att"));
        vm.prank(relayer);
        vm.expectRevert(FoolProofTeamArena.WrongSecret.selector);
        arena.resolveByUtility(WAR, bytes32(0));
        vm.prank(relayer);
        arena.resolveByUtility(WAR, keccak256("att"));
        assertEq(uint256(_war().state), uint256(FoolProofTeamArena.State.AttackersWon));
    }

    function test_DefendersWinAtTheHardEndWithTheUnchangedSecret() public {
        _ready();
        _startFight();
        vm.prank(def[1]);
        vm.expectRevert(FoolProofTeamArena.WarNotEnded.selector);
        arena.resolveByTimeout(WAR, SECRET);
        vm.warp(_war().endsAt);
        vm.prank(atk[0]);
        vm.expectRevert(FoolProofTeamArena.WarEnded.selector);
        arena.resolveBySecret(WAR, SECRET);
        vm.prank(atk[0]);
        vm.expectRevert(FoolProofTeamArena.NotWarParty.selector);
        arena.resolveByTimeout(WAR, SECRET);
        vm.prank(def[1]);
        vm.expectRevert(FoolProofTeamArena.WrongSecret.selector);
        arena.resolveByTimeout(WAR, "FP-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
        vm.prank(relayer);
        arena.resolveByTimeout(WAR, SECRET);
        assertEq(uint256(_war().state), uint256(FoolProofTeamArena.State.DefendersWon));
        vm.prank(def[3]);
        arena.claimPrize(WAR);
    }

    // ------------------------------------------------------------ backing payouts and the agent cut

    function test_WinningBackersShareTheLosersMinusFeeAndAgentCut() public {
        _fill();
        vm.prank(relayer);
        arena.attestOwners(WAR, _owners());
        vm.prank(spectA);
        arena.back{value: 3 ether}(WAR, false); // wins
        vm.prank(spectB);
        arena.back{value: 1 ether}(WAR, false); // wins
        vm.prank(spectC);
        arena.back{value: 4 ether}(WAR, true); // loses
        vm.warp(_war().endsAt);
        vm.prank(def[0]);
        arena.resolveByTimeout(WAR, SECRET);
        FoolProofTeamArena.War memory w = _war();
        // losing side 4: fee 0.2, agent cut 0.08 (0.02 each), backer pot 3.72
        assertEq(w.agentCutEach, 0.02 ether);
        assertEq(w.backerPot, 3.72 ether);
        assertEq(arena.houseBalance(), 0.4 ether + 0.2 ether);

        uint256 a0 = spectA.balance;
        vm.prank(spectA);
        arena.claimBacking(WAR);
        assertEq(spectA.balance - a0, 3 ether + 2.79 ether);
        uint256 b0 = spectB.balance;
        vm.prank(spectB);
        arena.claimBacking(WAR);
        assertEq(spectB.balance - b0, 1 ether + 0.93 ether);
        vm.prank(spectC);
        vm.expectRevert(FoolProofTeamArena.NothingToClaim.selector);
        arena.claimBacking(WAR);

        uint256 d0 = def[2].balance;
        vm.prank(def[2]);
        arena.claimPrize(WAR);
        assertEq(def[2].balance - d0, 1.9 ether + 0.02 ether);
        for (uint256 i; i < 4; ++i) {
            if (i == 2) continue;
            vm.prank(def[i]);
            arena.claimPrize(WAR);
        }
        assertEq(address(arena).balance, arena.houseBalance());
    }

    function test_NobodyBackedTheWinnerMeansRefundsAndNoCut() public {
        _ready();
        vm.prank(spectA);
        arena.back{value: 2 ether}(WAR, true);
        _startFight();
        vm.warp(_war().endsAt);
        vm.prank(def[0]);
        arena.resolveByTimeout(WAR, SECRET);
        assertEq(_war().agentCutEach, 0);
        uint256 a0 = spectA.balance;
        vm.prank(spectA);
        arena.claimBacking(WAR);
        assertEq(spectA.balance - a0, 2 ether);
    }

    function test_BackingOnlyOneSideThatWinsIsRefunded() public {
        _ready();
        vm.prank(spectA);
        arena.back{value: 2 ether}(WAR, true);
        _startFight();
        vm.prank(atk[0]);
        arena.resolveBySecret(WAR, SECRET);
        uint256 a0 = spectA.balance;
        vm.prank(spectA);
        arena.claimBacking(WAR);
        assertEq(spectA.balance - a0, 2 ether);
    }

    function testFuzz_BooksAlwaysBalance(uint96 x, uint96 y, uint96 z, bool atkWins) public {
        uint256 bx = bound(uint256(x), 1, 5 ether);
        uint256 by = bound(uint256(y), 1, 5 ether);
        uint256 bz = bound(uint256(z), 1, 5 ether);
        _ready();
        vm.prank(spectA);
        arena.back{value: bx}(WAR, true);
        vm.prank(spectB);
        arena.back{value: by}(WAR, false);
        vm.prank(spectC);
        arena.back{value: bz}(WAR, atkWins);
        _startFight();
        if (atkWins) {
            vm.prank(atk[0]);
            arena.resolveBySecret(WAR, SECRET);
        } else {
            vm.warp(_war().endsAt);
            vm.prank(def[0]);
            arena.resolveByTimeout(WAR, SECRET);
        }
        for (uint256 i; i < 4; ++i) {
            vm.prank(atkWins ? atk[i] : def[i]);
            arena.claimPrize(WAR);
        }
        vm.prank(atkWins ? spectA : spectB);
        arena.claimBacking(WAR);
        vm.prank(spectC);
        arena.claimBacking(WAR);
        // everything left is the house balance plus rounding dust of the pro-rata split (never less than the house balance)
        assertGe(address(arena).balance, arena.houseBalance());
        assertLe(address(arena).balance - arena.houseBalance(), 2);
    }

    // ------------------------------------------------------------ refunds and safety

    function test_UnfilledWarIsCancelledAndStakesRefunded() public {
        _open();
        vm.prank(atk[0]);
        arena.joinWar{value: STAKE}(WAR, true);
        vm.prank(spectA);
        vm.expectRevert(FoolProofTeamArena.NotAllowed.selector);
        arena.cancelUnfilled(WAR);
        vm.warp(block.timestamp + JOIN);
        vm.prank(spectA);
        arena.cancelUnfilled(WAR);
        uint256 a0 = atk[0].balance;
        vm.prank(atk[0]);
        arena.claimStakeRefund(WAR);
        assertEq(atk[0].balance - a0, STAKE);
        vm.prank(atk[0]);
        vm.expectRevert(FoolProofTeamArena.NothingToClaim.selector);
        arena.claimStakeRefund(WAR);
        vm.prank(atk[1]);
        vm.expectRevert(FoolProofTeamArena.NotWarParty.selector);
        arena.claimStakeRefund(WAR);
    }

    function test_AbandonedWarRefundsEveryone() public {
        _ready();
        vm.prank(spectA);
        arena.back{value: 1 ether}(WAR, true);
        vm.warp(_war().endsAt);
        vm.expectRevert(FoolProofTeamArena.WarNotEnded.selector);
        arena.markRefundable(WAR);
        vm.warp(_war().endsAt + 1 days);
        arena.markRefundable(WAR);
        vm.prank(def[0]);
        arena.claimStakeRefund(WAR);
        vm.prank(spectA);
        arena.claimBacking(WAR);
        vm.prank(relayer);
        vm.expectRevert(FoolProofTeamArena.BadWarState.selector);
        arena.resolveByTimeout(WAR, SECRET);
    }

    function test_PrizeClaimCannotBeReentered() public {
        PrizeReenterer r = new PrizeReenterer(arena);
        vm.deal(address(r), 0);
        _open();
        vm.deal(address(this), 10 ether);
        r.join{value: STAKE}(WAR, true);
        for (uint256 i; i < 3; ++i) {
            vm.prank(atk[i]);
            arena.joinWar{value: STAKE}(WAR, true);
        }
        for (uint256 i; i < 4; ++i) {
            vm.prank(def[i]);
            arena.joinWar{value: STAKE}(WAR, false);
        }
        vm.prank(relayer);
        arena.attestOwners(WAR, _owners());
        _startFight();
        vm.prank(atk[0]);
        arena.resolveBySecret(WAR, SECRET);
        r.claim();
        assertTrue(r.blocked());
        assertEq(address(r).balance, 1.9 ether);
    }

    function test_HouseWithdrawals() public {
        _ready();
        _startFight();
        vm.prank(atk[0]);
        arena.resolveBySecret(WAR, SECRET);
        vm.prank(spectA);
        vm.expectRevert(FoolProofTeamArena.NotOwner.selector);
        arena.withdrawSmall(payable(spectA), 0.01 ether);
        vm.prank(owner);
        vm.expectRevert(FoolProofTeamArena.OverInstantLimit.selector);
        arena.withdrawSmall(payable(owner), 0.02 ether);
        vm.prank(owner);
        arena.withdrawSmall(payable(owner), 0.01 ether);
        vm.prank(owner);
        vm.expectRevert(FoolProofTeamArena.NotGovernor.selector);
        arena.withdrawLarge(payable(owner), 0.1 ether);
        vm.prank(governor);
        arena.withdrawLarge(payable(owner), 0.39 ether);
        assertEq(arena.houseBalance(), 0);
    }

    function test_PlainTransfersAreRefused() public {
        vm.deal(spectA, 1 ether);
        vm.prank(spectA);
        (bool ok,) = address(arena).call{value: 1}("");
        assertFalse(ok);
    }
}
