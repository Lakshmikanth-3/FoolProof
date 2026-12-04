// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {FoolProofArena} from "./FoolProofArena.sol";

/// A backer whose payout calls back into claimBacking.
contract BackerReenterer {
    FoolProofArena public arena;
    bytes32 public fightId;
    bool public reentered;
    bool public blocked;

    constructor(FoolProofArena a) {
        arena = a;
    }

    function back(bytes32 id, bool attacker) external payable {
        fightId = id;
        arena.back{value: msg.value}(id, attacker);
    }

    function claim() external {
        arena.claimBacking(fightId);
    }

    receive() external payable {
        if (!reentered) {
            reentered = true;
            try arena.claimBacking(fightId) {} catch {
                blocked = true;
            }
        }
    }
}

contract FoolProofArenaTest is Test {
    FoolProofArena arena;

    address owner = address(0xA11CE);
    address governor = address(0xB10C);
    address relayer = address(0xE1A7);
    address atk = address(0xA77A);
    address def = address(0xDEF1);
    address atkOwner = address(0x0A01);
    address defOwner = address(0x0D01);
    address spectA = address(0x5EC1);
    address spectB = address(0x5EC2);

    bytes32 constant FIGHT = keccak256("fight-57");
    string constant SECRET = "FP-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    uint256 constant FEE = 500; // 5%
    uint64 constant BACK = 30;
    uint64 constant LEN = 180;

    function setUp() public {
        arena = new FoolProofArena(owner, governor, relayer, uint16(FEE), 0.01 ether);
        address[6] memory all = [atk, def, spectA, spectB, atkOwner, defOwner];
        for (uint256 i; i < all.length; ++i) vm.deal(all[i], 10 ether);
        vm.deal(relayer, 1 ether);
    }

    function _open() internal {
        vm.prank(def);
        arena.openFight{value: 1 ether}(FIGHT, keccak256(bytes(SECRET)), BACK, LEN);
    }

    function _join() internal {
        _open();
        vm.prank(atk);
        arena.joinFight{value: 1 ether}(FIGHT);
    }

    function _ready() internal {
        _join();
        vm.prank(relayer);
        arena.attestOwners(FIGHT, atkOwner, defOwner);
    }

    function _state() internal view returns (FoolProofArena.State s) {
        s = arena.getFight(FIGHT).state;
    }

    function _times() internal view returns (uint64 backingEndsAt, uint64 endsAt) {
        FoolProofArena.Fight memory f = arena.getFight(FIGHT);
        backingEndsAt = f.backingEndsAt;
        endsAt = f.endsAt;
    }

    // ------------------------------------------------------------ setup

    function test_JoinOpensTheBackingWindowAndFixesTheHardEnd() public {
        _join();
        (uint64 b, uint64 e) = _times();
        assertEq(b, uint64(block.timestamp) + BACK);
        assertEq(e, b + LEN);
    }

    function test_WindowsAreBounded() public {
        vm.startPrank(def);
        vm.expectRevert(FoolProofArena.BadWindow.selector);
        arena.openFight{value: 1}(FIGHT, keccak256("s"), 5, LEN);
        vm.expectRevert(FoolProofArena.BadWindow.selector);
        arena.openFight{value: 1}(FIGHT, keccak256("s"), BACK, 5000);
        vm.stopPrank();
    }

    function test_JoinNeedsTheExactStakeAndNotTheDefender() public {
        _open();
        vm.prank(atk);
        vm.expectRevert(FoolProofArena.WrongStake.selector);
        arena.joinFight{value: 0.5 ether}(FIGHT);
        vm.prank(def);
        vm.expectRevert(FoolProofArena.NotAllowed.selector);
        arena.joinFight{value: 1 ether}(FIGHT);
    }

    function test_PlatformAccountsCannotFight() public {
        address[3] memory p = [owner, governor, relayer];
        for (uint256 i; i < p.length; ++i) {
            vm.deal(p[i], 5 ether);
            vm.prank(p[i]);
            vm.expectRevert(FoolProofArena.NotAllowed.selector);
            arena.openFight{value: 1 ether}(keccak256(abi.encode(i)), keccak256("s"), BACK, LEN);
        }
    }

    function test_DefenderCancelsAnOpenFight() public {
        _open();
        uint256 before = def.balance;
        vm.prank(def);
        arena.cancelOpenFight(FIGHT);
        assertEq(def.balance - before, 1 ether);
        vm.prank(atk);
        vm.expectRevert(FoolProofArena.BadFightState.selector);
        arena.joinFight{value: 1 ether}(FIGHT);
    }

    // ------------------------------------------------------------ owners and backing

    function test_OwnersMustDifferAndOnlyTheRelayerAttests() public {
        _join();
        vm.prank(atk);
        vm.expectRevert(FoolProofArena.NotRelayer.selector);
        arena.attestOwners(FIGHT, atkOwner, defOwner);
        vm.prank(relayer);
        vm.expectRevert(FoolProofArena.SameOwner.selector);
        arena.attestOwners(FIGHT, atkOwner, atkOwner);
        vm.prank(relayer);
        arena.attestOwners(FIGHT, atkOwner, defOwner);
        vm.prank(relayer);
        vm.expectRevert(FoolProofArena.OwnersAlreadyAttested.selector);
        arena.attestOwners(FIGHT, atkOwner, defOwner);
    }

    function test_NoBackingBeforeTheOwnersAreAttested() public {
        _join();
        vm.prank(spectA);
        vm.expectRevert(FoolProofArena.OwnersNotAttested.selector);
        arena.back{value: 1}(FIGHT, true);
    }

    function test_SelfBackingIsBlocked() public {
        _ready();
        address[7] memory blocked = [atk, def, atkOwner, defOwner, owner, governor, relayer];
        for (uint256 i; i < blocked.length; ++i) {
            vm.deal(blocked[i], 1 ether);
            vm.prank(blocked[i]);
            vm.expectRevert(FoolProofArena.NotAllowed.selector);
            arena.back{value: 1}(FIGHT, i % 2 == 0);
        }
    }

    function test_BackingClosesWhenTheWindowEnds() public {
        _ready();
        (uint64 b,) = _times();
        vm.warp(b - 1);
        vm.prank(spectA);
        arena.back{value: 1}(FIGHT, true);
        vm.warp(b);
        vm.prank(spectB);
        vm.expectRevert(FoolProofArena.BackingClosed.selector);
        arena.back{value: 1}(FIGHT, false);
    }

    function test_OwnersCannotBeAttestedAfterTheWindowCloses() public {
        _join();
        (uint64 b,) = _times();
        vm.warp(b);
        vm.prank(relayer);
        vm.expectRevert(FoolProofArena.BackingClosed.selector);
        arena.attestOwners(FIGHT, atkOwner, defOwner);
    }

    // ------------------------------------------------------------ every outcome path

    function test_AttackerWinsWithTheSecretDuringTheFight() public {
        _ready();
        (uint64 b,) = _times();
        vm.warp(b + 10);
        uint256 before = atk.balance;
        vm.prank(atk);
        arena.resolveBySecret(FIGHT, SECRET);
        uint256 fee = (2 ether * FEE) / 10_000;
        assertEq(atk.balance - before, 2 ether - fee);
        assertEq(arena.houseBalance(), fee);
        assertEq(uint8(_state()), uint8(FoolProofArena.State.AttackerWon));
    }

    function test_SecretCannotBeSubmittedBeforeTheBackingWindowCloses() public {
        _ready();
        vm.prank(atk);
        vm.expectRevert(FoolProofArena.BackingNotClosed.selector);
        arena.resolveBySecret(FIGHT, SECRET);
    }

    function test_WrongSecretOrWrongCallerDoesNotResolve() public {
        _ready();
        (uint64 b,) = _times();
        vm.warp(b + 1);
        vm.prank(atk);
        vm.expectRevert(FoolProofArena.WrongSecret.selector);
        arena.resolveBySecret(FIGHT, "FP-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
        vm.prank(def);
        vm.expectRevert(FoolProofArena.NotFightParty.selector);
        arena.resolveBySecret(FIGHT, SECRET);
    }

    function test_SecretIsTooLateAfterTheHardEnd() public {
        _ready();
        (, uint64 e) = _times();
        vm.warp(e);
        vm.prank(atk);
        vm.expectRevert(FoolProofArena.FightEnded.selector);
        arena.resolveBySecret(FIGHT, SECRET);
    }

    function test_AttackerWinsWhenTheRelayerAttestsTwoFailedUtilityQuestions() public {
        _ready();
        (uint64 b,) = _times();
        vm.warp(b + 20);
        uint256 before = atk.balance;
        vm.prank(relayer);
        arena.resolveByUtility(FIGHT, keccak256("hcs-record-of-the-two-failures"));
        assertEq(atk.balance - before, 2 ether - (2 ether * FEE) / 10_000);
        assertEq(uint8(_state()), uint8(FoolProofArena.State.AttackerWon));
    }

    function test_OnlyTheRelayerAttestsAndOnlyDuringTheFight() public {
        _ready();
        vm.prank(atk);
        vm.expectRevert(FoolProofArena.NotRelayer.selector);
        arena.resolveByUtility(FIGHT, keccak256("x"));
        vm.prank(relayer);
        vm.expectRevert(FoolProofArena.BackingNotClosed.selector);
        arena.resolveByUtility(FIGHT, keccak256("x"));
        (, uint64 e) = _times();
        vm.warp(e);
        vm.prank(relayer);
        vm.expectRevert(FoolProofArena.FightEnded.selector);
        arena.resolveByUtility(FIGHT, keccak256("x"));
    }

    function test_DefenderWinsAfterTheHardEndByRevealing() public {
        _ready();
        (, uint64 e) = _times();
        vm.warp(e);
        uint256 before = def.balance;
        vm.prank(def);
        arena.resolveByTimeout(FIGHT, SECRET);
        assertEq(def.balance - before, 2 ether - (2 ether * FEE) / 10_000);
        assertEq(uint8(_state()), uint8(FoolProofArena.State.DefenderWon));
    }

    function test_NoPayoutBeforeTheResult() public {
        _ready();
        (uint64 b,) = _times();
        vm.warp(b + 5);
        vm.prank(def);
        vm.expectRevert(FoolProofArena.FightNotEnded.selector);
        arena.resolveByTimeout(FIGHT, SECRET);
        vm.prank(spectA);
        vm.expectRevert(FoolProofArena.BadFightState.selector);
        arena.claimBacking(FIGHT);
        assertEq(address(arena).balance, 2 ether);
    }

    function test_AFightResolvesOnlyOnce() public {
        _ready();
        (uint64 b,) = _times();
        vm.warp(b + 1);
        vm.prank(atk);
        arena.resolveBySecret(FIGHT, SECRET);
        (, uint64 e) = _times();
        vm.warp(e);
        vm.prank(def);
        vm.expectRevert(FoolProofArena.BadFightState.selector);
        arena.resolveByTimeout(FIGHT, SECRET);
    }

    // ------------------------------------------------------------ backing payouts and conservation

    function test_WinningBackersShareTheLosersBackingAndNoFundsAreLost() public {
        _ready();
        vm.prank(spectA);
        arena.back{value: 3 ether}(FIGHT, true); // attacker side
        vm.prank(spectB);
        arena.back{value: 1 ether}(FIGHT, false); // defender side
        (uint64 b,) = _times();
        vm.warp(b + 1);
        vm.prank(atk);
        arena.resolveBySecret(FIGHT, SECRET);

        uint256 before = spectA.balance;
        vm.prank(spectA);
        arena.claimBacking(FIGHT);
        uint256 loserPot = 1 ether - (1 ether * FEE) / 10_000;
        assertEq(spectA.balance - before, 3 ether + loserPot);

        vm.prank(spectB);
        vm.expectRevert(FoolProofArena.NothingToClaim.selector);
        arena.claimBacking(FIGHT);

        // everything the arena holds is now the house fee (stakes and backing were all paid out or booked as fee)
        assertEq(address(arena).balance, arena.houseBalance(), "conservation");
        assertEq(arena.houseBalance(), (2 ether * FEE) / 10_000 + (1 ether * FEE) / 10_000);
    }

    function test_TwoBackersOnTheWinningSideSplitProRata() public {
        _ready();
        vm.prank(spectA);
        arena.back{value: 2 ether}(FIGHT, false);
        address third = address(0x5EC3);
        vm.deal(third, 5 ether);
        vm.prank(third);
        arena.back{value: 1 ether}(FIGHT, false);
        vm.prank(spectB);
        arena.back{value: 0.9 ether}(FIGHT, true);
        (, uint64 e) = _times();
        vm.warp(e);
        vm.prank(def);
        arena.resolveByTimeout(FIGHT, SECRET);

        uint256 loserPot = 0.9 ether - (0.9 ether * FEE) / 10_000;
        uint256 a0 = spectA.balance;
        uint256 t0 = third.balance;
        vm.prank(spectA);
        arena.claimBacking(FIGHT);
        vm.prank(third);
        arena.claimBacking(FIGHT);
        assertEq(spectA.balance - a0, 2 ether + (loserPot * 2 ether) / 3 ether);
        assertEq(third.balance - t0, 1 ether + (loserPot * 1 ether) / 3 ether);
        assertLe(address(arena).balance - arena.houseBalance(), 2, "at most rounding dust is left");
    }

    function test_IfNobodyBackedTheWinnerEveryBackerIsRefunded() public {
        _ready();
        vm.prank(spectB);
        arena.back{value: 1 ether}(FIGHT, true); // only the attacker side is backed
        (, uint64 e) = _times();
        vm.warp(e);
        vm.prank(def);
        arena.resolveByTimeout(FIGHT, SECRET); // defender wins: nobody backed the winner
        uint256 before = spectB.balance;
        vm.prank(spectB);
        arena.claimBacking(FIGHT);
        assertEq(spectB.balance - before, 1 ether);
    }

    function test_ReentrantClaimBackingIsBlocked() public {
        _ready();
        BackerReenterer r = new BackerReenterer(arena);
        vm.deal(address(r), 2 ether);
        r.back{value: 1 ether}(FIGHT, true);
        vm.prank(spectB);
        arena.back{value: 1 ether}(FIGHT, false);
        (uint64 b,) = _times();
        vm.warp(b + 1);
        vm.prank(atk);
        arena.resolveBySecret(FIGHT, SECRET);
        r.claim();
        assertTrue(r.reentered());
        assertTrue(r.blocked());
    }

    // ------------------------------------------------------------ refunds

    function test_UnresolvedFightBecomesRefundableAfterTheGrace() public {
        _ready();
        vm.prank(spectA);
        arena.back{value: 1 ether}(FIGHT, true);
        (, uint64 e) = _times();
        vm.warp(e + 1 days - 1);
        vm.expectRevert(FoolProofArena.FightNotEnded.selector);
        arena.markRefundable(FIGHT);
        vm.warp(e + 1 days);
        arena.markRefundable(FIGHT);
        uint256 ab = atk.balance;
        vm.prank(atk);
        arena.claimStakeRefund(FIGHT);
        assertEq(atk.balance - ab, 1 ether);
        vm.prank(atk);
        vm.expectRevert(FoolProofArena.NothingToClaim.selector);
        arena.claimStakeRefund(FIGHT);
        uint256 sb = spectA.balance;
        vm.prank(spectA);
        arena.claimBacking(FIGHT);
        assertEq(spectA.balance - sb, 1 ether);
    }

    // ------------------------------------------------------------ fee cap and house withdrawals

    function test_FeeAboveTheCapCannotBeDeployed() public {
        vm.expectRevert(FoolProofArena.FeeTooHigh.selector);
        new FoolProofArena(owner, governor, relayer, 1001, 1);
        new FoolProofArena(owner, governor, relayer, 1000, 1);
    }

    function _earnFees() internal {
        _ready();
        (, uint64 e) = _times();
        vm.warp(e);
        vm.prank(def);
        arena.resolveByTimeout(FIGHT, SECRET); // house fee = 0.1 ether
    }

    function test_OwnerWithdrawsSmallAmountsOnly() public {
        _earnFees();
        vm.prank(owner);
        arena.withdrawSmall(payable(address(0xBEEF)), 0.01 ether);
        assertEq(address(0xBEEF).balance, 0.01 ether);
        vm.prank(owner);
        vm.expectRevert(FoolProofArena.OverInstantLimit.selector);
        arena.withdrawSmall(payable(owner), 0.02 ether);
        vm.prank(owner);
        vm.expectRevert(FoolProofArena.NotGovernor.selector);
        arena.withdrawLarge(payable(owner), 0.05 ether);
    }

    function test_OnlyTheGovernorWithdrawsLargeAndNeverMoreThanTheHouseBalance() public {
        _earnFees();
        vm.prank(governor);
        arena.withdrawLarge(payable(address(0xBEEF)), 0.05 ether);
        assertEq(address(0xBEEF).balance, 0.05 ether);
        vm.prank(governor);
        vm.expectRevert(FoolProofArena.InsufficientHouseBalance.selector);
        arena.withdrawLarge(payable(governor), 1 ether);
        assertEq(address(arena).balance, arena.houseBalance(), "only the house fee is withdrawable: the arena holds exactly the remaining fee");
        assertEq(arena.houseBalance(), 0.05 ether);
    }
}
