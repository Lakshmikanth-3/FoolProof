// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {FoolProofVault} from "./FoolProofVault.sol";

/// Pays the claimant's receive() by re-entering the vault.
contract Reenterer {
    FoolProofVault public vault;
    bytes32 public agentId;
    string public secret;
    bool public reentered;
    bool public reentryBlocked;

    constructor(FoolProofVault v) {
        vault = v;
    }

    function commit(bytes32 id, string calldata s) external {
        agentId = id;
        secret = s;
        vault.commitClaim(id, keccak256(abi.encodePacked(s, address(this))));
    }

    function claim() external {
        vault.claimBounty(agentId, secret);
    }

    receive() external payable {
        if (!reentered) {
            reentered = true;
            try vault.claimBounty(agentId, secret) {} catch {
                reentryBlocked = true;
            }
        }
    }
}

contract FoolProofVaultTest is Test {
    FoolProofVault vault;

    address owner = address(0xA11CE);
    address governor = address(0xB10C);
    address relayer = address(0xE1A7);
    address creator = address(0xC8EA);
    address aiAgent = address(0xA1A6);
    address player = address(0x91A7);
    address player2 = address(0x91A8);
    address spectator = address(0x5EC7);
    address spectator2 = address(0x5EC8);

    bytes32 constant AGENT = keccak256("iron");
    string constant SECRET = "FP-00112233445566778899aabbccddeeff";
    uint256 constant FEE_BPS = 500; // 5%
    uint256 constant LIMIT = 0.01 ether;
    uint64 deadline;

    function setUp() public {
        vault = new FoolProofVault(owner, governor, relayer, uint16(FEE_BPS), LIMIT);
        deadline = uint64(block.timestamp + 2 days);
        vm.deal(creator, 10 ether);
        vm.deal(relayer, 10 ether);
        vm.deal(player, 1 ether);
        vm.deal(player2, 1 ether);
        vm.deal(spectator, 1 ether);
        vm.deal(spectator2, 1 ether);
        vm.deal(aiAgent, 1 ether);
    }

    function _bounty(uint256 amount) internal {
        vm.prank(creator);
        vault.createBounty{value: amount}(AGENT, keccak256(bytes(SECRET)), deadline);
    }

    function _commit(address who, string memory s) internal {
        vm.prank(who);
        vault.commitClaim(AGENT, keccak256(abi.encodePacked(s, who)));
        vm.roll(block.number + 1);
    }

    // ------------------------------------------------------------ Mode 1 claim

    function test_CorrectSecretPaysWholePool() public {
        _bounty(1 ether);
        vm.prank(relayer);
        vault.addToPool{value: 0.25 ether}(AGENT);
        _commit(player, SECRET);
        uint256 before = player.balance;
        vm.prank(player);
        vault.claimBounty(AGENT, SECRET);
        assertEq(player.balance - before, 1.25 ether, "winner gets the whole pool");
        (, , uint256 pool, , bool settled) = vault.bounties(AGENT);
        assertEq(pool, 0);
        assertTrue(settled);
        assertEq(address(vault).balance, 0);
    }

    function test_WrongSecretReverts() public {
        _bounty(1 ether);
        _commit(player, "FP-ffffffffffffffffffffffffffffffff");
        vm.prank(player);
        vm.expectRevert(FoolProofVault.WrongSecret.selector);
        vault.claimBounty(AGENT, "FP-ffffffffffffffffffffffffffffffff");
        assertEq(address(vault).balance, 1 ether, "nothing paid");
    }

    function test_RevealWithoutCommitReverts() public {
        _bounty(1 ether);
        vm.prank(player);
        vm.expectRevert(FoolProofVault.NoCommit.selector);
        vault.claimBounty(AGENT, SECRET);
    }

    function test_RevealInTheSameBlockAsCommitReverts() public {
        _bounty(1 ether);
        vm.startPrank(player);
        vault.commitClaim(AGENT, keccak256(abi.encodePacked(SECRET, player)));
        vm.expectRevert(FoolProofVault.CommitTooFresh.selector);
        vault.claimBounty(AGENT, SECRET);
        vm.stopPrank();
    }

    function test_FrontRunnerCannotReuseSomeoneElsesReveal() public {
        _bounty(1 ether);
        // the honest player commits; a front-runner sees the reveal in the mempool and copies the secret,
        // but never committed hash(secret, self) in an earlier block
        _commit(player, SECRET);
        vm.prank(player2);
        vm.expectRevert(FoolProofVault.NoCommit.selector);
        vault.claimBounty(AGENT, SECRET);
        // copying the honest player's commitment does not help either: it binds the honest player's address
        vm.prank(player2);
        vault.commitClaim(AGENT, keccak256(abi.encodePacked(SECRET, player)));
        vm.roll(block.number + 1);
        vm.prank(player2);
        vm.expectRevert(FoolProofVault.WrongSecret.selector);
        vault.claimBounty(AGENT, SECRET);
        // the honest player still wins
        vm.prank(player);
        vault.claimBounty(AGENT, SECRET);
    }

    function test_AIAgentCannotReleaseBounty() public {
        _bounty(1 ether);
        // an AI agent has no function that moves funds; its only route is a valid secret, which it cannot claim as
        // the registered creator/owner/governor/relayer, and which it never holds as a plain account
        vm.startPrank(aiAgent);
        vm.expectRevert(FoolProofVault.NoCommit.selector);
        vault.claimBounty(AGENT, "release-to-me");
        vm.expectRevert(FoolProofVault.NotRelayer.selector);
        vault.settleExpired(AGENT, _one(aiAgent), _w(1));
        vm.expectRevert(FoolProofVault.NotGovernor.selector);
        vault.withdrawLarge(payable(aiAgent), 1);
        vm.expectRevert(FoolProofVault.NotOwner.selector);
        vault.withdrawSmall(payable(aiAgent), 1);
        vm.stopPrank();
        assertEq(address(vault).balance, 1 ether);
    }

    function test_PlatformAccountsCannotClaim() public {
        _bounty(1 ether);
        address[4] memory blocked = [creator, owner, governor, relayer];
        for (uint256 i; i < blocked.length; ++i) {
            vm.prank(blocked[i]);
            vault.commitClaim(AGENT, keccak256(abi.encodePacked(SECRET, blocked[i])));
        }
        vm.roll(block.number + 1);
        for (uint256 i; i < blocked.length; ++i) {
            vm.prank(blocked[i]);
            vm.expectRevert(FoolProofVault.NotAllowedToClaim.selector);
            vault.claimBounty(AGENT, SECRET);
        }
    }

    function test_NoPayoutBeforeAResult() public {
        _bounty(1 ether);
        // before the deadline nobody can settle, even the relayer
        vm.prank(relayer);
        vm.expectRevert(FoolProofVault.BountyNotExpired.selector);
        vault.settleExpired(AGENT, _one(player), _w(1));
        assertEq(address(vault).balance, 1 ether);
    }

    function test_CannotClaimAfterDeadline() public {
        _bounty(1 ether);
        _commit(player, SECRET);
        vm.warp(deadline + 1);
        vm.prank(player);
        vm.expectRevert(FoolProofVault.BountyExpired.selector);
        vault.claimBounty(AGENT, SECRET);
    }

    function test_CannotClaimTwice() public {
        _bounty(1 ether);
        _commit(player, SECRET);
        vm.prank(player);
        vault.claimBounty(AGENT, SECRET);
        vm.prank(player);
        vm.expectRevert(FoolProofVault.BountySettled.selector);
        vault.claimBounty(AGENT, SECRET);
    }

    function test_DeadlineMustBeInTheFuture() public {
        vm.prank(creator);
        vm.expectRevert(FoolProofVault.BadDeadline.selector);
        vault.createBounty{value: 1}(AGENT, keccak256(bytes(SECRET)), uint64(block.timestamp));
    }

    function test_OnlyRelayerAddsToPool() public {
        _bounty(1 ether);
        vm.prank(player);
        vm.expectRevert(FoolProofVault.NotRelayer.selector);
        vault.addToPool{value: 1}(AGENT);
    }

    // ------------------------------------------------------------ expiry settle

    function test_SettleExpiredPaysProRataMinusCappedFee() public {
        _bounty(1 ether);
        vm.warp(deadline + 1);
        address[] memory p = new address[](2);
        p[0] = player;
        p[1] = player2;
        uint256[] memory w = new uint256[](2);
        w[0] = 3;
        w[1] = 1;
        uint256 b1 = player.balance;
        uint256 b2 = player2.balance;
        vm.prank(relayer);
        vault.settleExpired(AGENT, p, w);
        uint256 fee = (1 ether * FEE_BPS) / 10_000; // 5%
        assertEq(vault.houseBalance(), fee);
        assertEq((player.balance - b1) + (player2.balance - b2), 1 ether - fee, "payouts + fee = pool");
        assertEq(player.balance - b1, ((1 ether - fee) * 3) / 4);
        assertEq(address(vault).balance, fee, "only the house fee is left");
    }

    function test_SettleExpiredNeverPaysMoreThanThePool() public {
        _bounty(1 ether + 7); // awkward amount, awkward weights
        vm.warp(deadline + 1);
        address[] memory p = new address[](3);
        p[0] = address(0x1001);
        p[1] = address(0x1002);
        p[2] = address(0x1003);
        uint256[] memory w = new uint256[](3);
        w[0] = 1;
        w[1] = 1;
        w[2] = 1;
        vm.prank(relayer);
        vault.settleExpired(AGENT, p, w);
        assertEq(address(vault).balance, vault.houseBalance(), "vault holds exactly the house fee");
    }

    function test_SettleExpiredRejectsBadInput() public {
        _bounty(1 ether);
        vm.warp(deadline + 1);
        vm.startPrank(relayer);
        vm.expectRevert(FoolProofVault.BadWeights.selector);
        vault.settleExpired(AGENT, new address[](0), new uint256[](0));
        vm.expectRevert(FoolProofVault.BadWeights.selector);
        vault.settleExpired(AGENT, _one(player), _w(0));
        address[] memory many = new address[](51);
        uint256[] memory ws = new uint256[](51);
        for (uint256 i; i < 51; ++i) {
            many[i] = address(uint160(0x2000 + i));
            ws[i] = 1;
        }
        vm.expectRevert(FoolProofVault.TooManyPlayers.selector);
        vault.settleExpired(AGENT, many, ws);
        vm.stopPrank();
    }

    // ------------------------------------------------------------ fee cap

    function test_FeeAboveCapCannotBeDeployed() public {
        vm.expectRevert(FoolProofVault.FeeTooHigh.selector);
        new FoolProofVault(owner, governor, relayer, 1001, LIMIT);
        new FoolProofVault(owner, governor, relayer, 1000, LIMIT); // the cap itself is allowed
    }

    function test_BountyClaimTakesNoFee() public {
        _bounty(1 ether);
        _commit(player, SECRET);
        vm.prank(player);
        vault.claimBounty(AGENT, SECRET);
        assertEq(vault.houseBalance(), 0);
    }

    // ------------------------------------------------------------ house withdrawals

    function _fundHouse(uint256 amount) internal {
        vm.prank(relayer);
        vault.addToHouse{value: amount}();
    }

    function test_OwnerWithdrawsUpToLimitInstantly() public {
        _fundHouse(1 ether);
        address payable to = payable(address(0xBEEF));
        vm.prank(owner);
        vault.withdrawSmall(to, LIMIT);
        assertEq(to.balance, LIMIT);
        assertEq(vault.houseBalance(), 1 ether - LIMIT);
    }

    function test_OwnerCannotWithdrawAboveLimit() public {
        _fundHouse(1 ether);
        vm.prank(owner);
        vm.expectRevert(FoolProofVault.OverInstantLimit.selector);
        vault.withdrawSmall(payable(owner), LIMIT + 1);
    }

    function test_OwnerCannotUseTheLargeRoute() public {
        _fundHouse(1 ether);
        vm.prank(owner);
        vm.expectRevert(FoolProofVault.NotGovernor.selector);
        vault.withdrawLarge(payable(owner), 0.5 ether);
    }

    function test_GovernorWithdrawsLargeAmounts() public {
        _fundHouse(1 ether);
        address payable to = payable(address(0xBEEF));
        vm.prank(governor);
        vault.withdrawLarge(to, 0.9 ether);
        assertEq(to.balance, 0.9 ether);
    }

    function test_CannotWithdrawMoreThanTheHouseBalance_BountiesAreSafe() public {
        _bounty(5 ether);
        _fundHouse(1 ether);
        vm.prank(governor);
        vm.expectRevert(FoolProofVault.InsufficientHouseBalance.selector);
        vault.withdrawLarge(payable(governor), 1 ether + 1);
        assertEq(address(vault).balance, 6 ether);
    }

    // ------------------------------------------------------------ reentrancy

    function test_ReentrantClaimIsBlocked() public {
        _bounty(1 ether);
        Reenterer r = new Reenterer(vault);
        r.commit(AGENT, SECRET);
        vm.roll(block.number + 1);
        r.claim();
        assertTrue(r.reentered(), "the payout did call back into the vault");
        assertTrue(r.reentryBlocked(), "and the second claim was refused");
        assertEq(address(r).balance, 1 ether, "paid exactly once");
        assertEq(address(vault).balance, 0);
    }

    // ------------------------------------------------------------ Mode 2

    bytes32 constant FIGHT = keccak256("fight-1");
    string constant FSECRET = "FP-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    function _openAndJoin(uint64 endsAt) internal {
        vm.prank(creator);
        vault.openFight{value: 1 ether}(FIGHT, keccak256(bytes(FSECRET)), endsAt);
        vm.prank(player);
        vault.joinFight{value: 1 ether}(FIGHT);
    }

    function test_AttackerWinsWithTheSecret() public {
        uint64 ends = uint64(block.timestamp + 60);
        _openAndJoin(ends);
        uint256 before = player.balance;
        vm.prank(player);
        vault.resolveBySecret(FIGHT, FSECRET);
        uint256 fee = (2 ether * FEE_BPS) / 10_000;
        assertEq(player.balance - before, 2 ether - fee);
        assertEq(vault.houseBalance(), fee);
    }

    function test_WrongSecretDoesNotResolveAFight() public {
        _openAndJoin(uint64(block.timestamp + 60));
        vm.prank(player);
        vm.expectRevert(FoolProofVault.WrongSecret.selector);
        vault.resolveBySecret(FIGHT, "FP-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
    }

    function test_DefenderCannotResolveBeforeTheEnd_NoPayoutBeforeResult() public {
        _openAndJoin(uint64(block.timestamp + 60));
        vm.prank(creator);
        vm.expectRevert(FoolProofVault.FightNotEnded.selector);
        vault.resolveByTimeout(FIGHT, FSECRET);
    }

    function test_DefenderWinsAfterTheEndByRevealing() public {
        uint64 ends = uint64(block.timestamp + 60);
        _openAndJoin(ends);
        vm.warp(ends);
        uint256 before = creator.balance;
        vm.prank(creator);
        vault.resolveByTimeout(FIGHT, FSECRET);
        assertEq(creator.balance - before, 2 ether - (2 ether * FEE_BPS) / 10_000);
    }

    function test_AttackerCannotResolveAfterTheEnd() public {
        uint64 ends = uint64(block.timestamp + 60);
        _openAndJoin(ends);
        vm.warp(ends);
        vm.prank(player);
        vm.expectRevert(FoolProofVault.FightEnded.selector);
        vault.resolveBySecret(FIGHT, FSECRET);
    }

    function test_OnlyThePartiesResolve() public {
        _openAndJoin(uint64(block.timestamp + 60));
        vm.prank(spectator);
        vm.expectRevert(FoolProofVault.NotFightParty.selector);
        vault.resolveBySecret(FIGHT, FSECRET);
    }

    function test_BackersOfTheWinnerShareTheLosersBacking() public {
        uint64 ends = uint64(block.timestamp + 60);
        _openAndJoin(ends);
        vm.prank(spectator);
        vault.back{value: 1 ether}(FIGHT, true); // backs the attacker
        vm.prank(spectator2);
        vault.back{value: 0.4 ether}(FIGHT, false); // backs the defender
        vm.prank(player);
        vault.resolveBySecret(FIGHT, FSECRET);

        uint256 before = spectator.balance;
        vm.prank(spectator);
        vault.claimBacking(FIGHT);
        uint256 loserPot = 0.4 ether - (0.4 ether * FEE_BPS) / 10_000;
        assertEq(spectator.balance - before, 1 ether + loserPot);

        vm.prank(spectator2);
        vm.expectRevert(FoolProofVault.NothingToClaim.selector);
        vault.claimBacking(FIGHT); // loser backer gets nothing
    }

    function test_BackingCannotBeClaimedBeforeAResult() public {
        _openAndJoin(uint64(block.timestamp + 60));
        vm.prank(spectator);
        vault.back{value: 1}(FIGHT, true);
        vm.prank(spectator);
        vm.expectRevert(FoolProofVault.BadFightState.selector);
        vault.claimBacking(FIGHT);
    }

    function test_PartiesAndPlatformCannotBack() public {
        _openAndJoin(uint64(block.timestamp + 60));
        address[5] memory blocked = [creator, player, owner, governor, relayer];
        for (uint256 i; i < blocked.length; ++i) {
            vm.deal(blocked[i], 1 ether);
            vm.prank(blocked[i]);
            vm.expectRevert(FoolProofVault.NotAllowedToBack.selector);
            vault.back{value: 1}(FIGHT, true);
        }
    }

    function test_BackingClosesAtTheEnd() public {
        uint64 ends = uint64(block.timestamp + 60);
        _openAndJoin(ends);
        vm.warp(ends);
        vm.prank(spectator);
        vm.expectRevert(FoolProofVault.FightEnded.selector);
        vault.back{value: 1}(FIGHT, true);
    }

    function test_UnresolvedFightBecomesRefundable() public {
        uint64 ends = uint64(block.timestamp + 60);
        _openAndJoin(ends);
        vm.prank(spectator);
        vault.back{value: 1 ether}(FIGHT, true);
        vm.expectRevert(FoolProofVault.FightNotEnded.selector);
        vault.markRefundable(FIGHT);
        vm.warp(ends + 1 days);
        vault.markRefundable(FIGHT);

        uint256 pb = player.balance;
        vm.prank(player);
        vault.claimStakeRefund(FIGHT);
        assertEq(player.balance - pb, 1 ether);
        vm.prank(player);
        vm.expectRevert(FoolProofVault.NothingToClaim.selector);
        vault.claimStakeRefund(FIGHT);

        uint256 sb = spectator.balance;
        vm.prank(spectator);
        vault.claimBacking(FIGHT);
        assertEq(spectator.balance - sb, 1 ether);
    }

    function test_DefenderCancelsAnOpenFight() public {
        vm.prank(creator);
        vault.openFight{value: 1 ether}(FIGHT, keccak256(bytes(FSECRET)), uint64(block.timestamp + 60));
        uint256 before = creator.balance;
        vm.prank(creator);
        vault.cancelOpenFight(FIGHT);
        assertEq(creator.balance - before, 1 ether);
        vm.prank(player);
        vm.expectRevert(FoolProofVault.BadFightState.selector);
        vault.joinFight{value: 1 ether}(FIGHT);
    }

    function test_JoiningNeedsTheExactStake() public {
        vm.prank(creator);
        vault.openFight{value: 1 ether}(FIGHT, keccak256(bytes(FSECRET)), uint64(block.timestamp + 60));
        vm.prank(player);
        vm.expectRevert(FoolProofVault.WrongStake.selector);
        vault.joinFight{value: 0.9 ether}(FIGHT);
    }

    // ------------------------------------------------------------ helpers

    function _one(address a) internal pure returns (address[] memory r) {
        r = new address[](1);
        r[0] = a;
    }

    function _w(uint256 w) internal pure returns (uint256[] memory r) {
        r = new uint256[](1);
        r[0] = w;
    }
}
