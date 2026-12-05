// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title FoolProofTeamArena
 * @notice Agent War: 4 attacker agents against 4 defender agents, with spectators backing a team. Testnet ETH on Base Sepolia.
 *
 * Flow of one war:
 *   1. Relayer: openWar(warId, secretHash, stake, backingSecs, fightSecs, joinSecs). The defenders' secret is fixed here.
 *   2. Agents: joinWar(warId, attacker) with the stake, until each team has 4 members. The 8th join opens the backing window
 *      (backingSecs) and fixes the start of the fight (when backing closes) and its hard end (fightSecs later).
 *   3. Relayer: attestOwners(warId, owners). The human owners of the 8 agents (read from their ENS names). No owner may have
 *      an agent on both teams, and no owner may back. Backing opens only after this.
 *   4. Spectators: back(warId, attackers) until the backing window closes.
 *   5. The war is played off-chain. It ends in exactly one of three ways:
 *        - resolveBySecret: an attacker submits the secret the team put together (hash must match)  -> attackers win
 *        - resolveByUtility: the relayer attests the defenders failed the plain-question rule        -> attackers win
 *        - resolveByTimeout: after the hard end a defender (or the relayer) reveals the unchanged secret -> defenders win
 *      If nobody resolves within a day after the end, or the teams do not fill in time, refunds open.
 *   6. The 4 winners share all 8 stakes minus the house fee (claimPrize). Winning backers get their backing back plus a
 *      pro-rata share of the losing side's backing, minus the house fee and minus the agent cut. The agent cut (agentBps of
 *      the losing side's backing) is shared equally by the 4 winning agents. If nobody backed the winner, backers are refunded.
 *
 * House fee and agent cut are capped. Large house withdrawals go through the Bloxchain governed account.
 */
contract FoolProofTeamArena is ReentrancyGuard {
    error NotRelayer();
    error NotOwner();
    error NotGovernor();
    error ZeroAddress();
    error FeeTooHigh();
    error BadWindow();
    error WarExists();
    error BadWarState();
    error WrongStake();
    error TeamFull();
    error JoinClosed();
    error AlreadyMember();
    error BackingClosed();
    error BackingNotClosed();
    error WarEnded();
    error WarNotEnded();
    error NotWarParty();
    error NotAllowed();
    error OwnersNotAttested();
    error OwnersAlreadyAttested();
    error SameOwnerOnBothTeams();
    error WrongSecret();
    error NothingToClaim();
    error OverInstantLimit();
    error InsufficientHouseBalance();
    error TransferFailed();

    enum State {
        None,
        Filling, // open, agents are joining
        Full, // both teams full: backing window, then the fight, then resolution
        AttackersWon,
        DefendersWon,
        Refundable
    }
    enum How {
        Secret,
        Utility,
        Timeout
    }

    uint8 public constant TEAM = 4;

    struct War {
        bytes32 secretHash;
        uint256 stake;
        uint64 backingSecs;
        uint64 fightSecs;
        uint64 joinDeadline;
        uint64 backingEndsAt;
        uint64 endsAt;
        State state;
        bool ownersSet;
        uint8 nAtk;
        uint8 nDef;
        address[4] attackers;
        address[4] defenders;
        uint256 backAtk;
        uint256 backDef;
        uint256 prizeEach; // set at resolution: each winning agent's share of the stakes
        uint256 agentCutEach; // set at resolution: each winning agent's share of the agent cut
        uint256 backerPot; // set at resolution: what the winning backers share on top of their own backing
    }

    event WarOpened(bytes32 indexed warId, bytes32 secretHash, uint256 stake, uint64 backingSecs, uint64 fightSecs, uint64 joinDeadline);
    event WarJoined(bytes32 indexed warId, address indexed agent, bool attacker, uint8 slot);
    event WarFull(bytes32 indexed warId, uint64 backingEndsAt, uint64 endsAt);
    event OwnersAttested(bytes32 indexed warId, address[8] owners);
    event Backed(bytes32 indexed warId, address indexed backer, bool onAttackers, uint256 amount);
    event WarResolved(bytes32 indexed warId, bool attackersWon, How how, bytes32 attestation, uint256 prizeEach, uint256 agentCutEach, uint256 houseFee);
    event WarRefundable(bytes32 indexed warId);
    event PrizeClaimed(bytes32 indexed warId, address indexed agent, uint256 amount);
    event BackingClaimed(bytes32 indexed warId, address indexed backer, uint256 amount);
    event StakeRefunded(bytes32 indexed warId, address indexed agent, uint256 amount);
    event Withdrawn(address indexed by, address indexed to, uint256 amount, bool large);

    uint16 public constant MAX_FEE_BPS = 1000;
    uint16 public constant MAX_AGENT_BPS = 500;
    uint16 public constant BPS = 10_000;
    uint64 public constant MIN_BACKING = 10;
    uint64 public constant MAX_BACKING = 600;
    uint64 public constant MIN_FIGHT = 60;
    uint64 public constant MAX_FIGHT = 600;
    uint64 public constant MIN_JOIN = 60;
    uint64 public constant MAX_JOIN = 1 days;
    uint64 public constant GRACE = 1 days;

    address public immutable owner;
    address public immutable governor;
    address public immutable relayer;
    uint16 public immutable feeBps;
    uint16 public immutable agentBps;
    uint256 public immutable instantLimit;

    uint256 public houseBalance;
    mapping(bytes32 => War) internal wars;
    /// 0 = not a member, 1 = attacker, 2 = defender
    mapping(bytes32 => mapping(address => uint8)) public memberOf;
    mapping(bytes32 => mapping(address => bool)) public isAgentOwner;
    mapping(bytes32 => mapping(address => uint256)) public backedAtk;
    mapping(bytes32 => mapping(address => uint256)) public backedDef;
    mapping(bytes32 => mapping(address => bool)) public paidOut;

    constructor(address owner_, address governor_, address relayer_, uint16 feeBps_, uint16 agentBps_, uint256 instantLimit_) {
        if (owner_ == address(0) || governor_ == address(0) || relayer_ == address(0)) revert ZeroAddress();
        if (feeBps_ > MAX_FEE_BPS || agentBps_ > MAX_AGENT_BPS) revert FeeTooHigh();
        owner = owner_;
        governor = governor_;
        relayer = relayer_;
        feeBps = feeBps_;
        agentBps = agentBps_;
        instantLimit = instantLimit_;
    }

    modifier onlyRelayer() {
        if (msg.sender != relayer) revert NotRelayer();
        _;
    }

    function getWar(bytes32 warId) external view returns (War memory) {
        return wars[warId];
    }

    function _isPlatform(address a) internal view returns (bool) {
        return a == owner || a == governor || a == relayer;
    }

    // ------------------------------------------------------------------ setup of a war

    /// @notice The relayer opens a war. Stake, windows and the secret's hash are fixed here and cannot change later.
    function openWar(bytes32 warId, bytes32 secretHash, uint256 stake, uint64 backingSecs, uint64 fightSecs, uint64 joinSecs) external onlyRelayer {
        if (wars[warId].state != State.None) revert WarExists();
        if (backingSecs < MIN_BACKING || backingSecs > MAX_BACKING || fightSecs < MIN_FIGHT || fightSecs > MAX_FIGHT || joinSecs < MIN_JOIN || joinSecs > MAX_JOIN) {
            revert BadWindow();
        }
        if (stake == 0 || secretHash == bytes32(0)) revert WrongStake();
        War storage w = wars[warId];
        w.secretHash = secretHash;
        w.stake = stake;
        w.backingSecs = backingSecs;
        w.fightSecs = fightSecs;
        w.joinDeadline = uint64(block.timestamp) + joinSecs;
        w.state = State.Filling;
        emit WarOpened(warId, secretHash, stake, backingSecs, fightSecs, w.joinDeadline);
    }

    /// @notice An agent joins a team with the stake. The 8th join opens backing and fixes the start and the hard end.
    function joinWar(bytes32 warId, bool attacker) external payable {
        War storage w = wars[warId];
        if (w.state != State.Filling) revert BadWarState();
        if (block.timestamp >= w.joinDeadline) revert JoinClosed();
        if (msg.value != w.stake) revert WrongStake();
        if (_isPlatform(msg.sender)) revert NotAllowed();
        if (memberOf[warId][msg.sender] != 0) revert AlreadyMember();
        uint8 slot;
        if (attacker) {
            if (w.nAtk == TEAM) revert TeamFull();
            slot = w.nAtk++;
            w.attackers[slot] = msg.sender;
            memberOf[warId][msg.sender] = 1;
        } else {
            if (w.nDef == TEAM) revert TeamFull();
            slot = w.nDef++;
            w.defenders[slot] = msg.sender;
            memberOf[warId][msg.sender] = 2;
        }
        emit WarJoined(warId, msg.sender, attacker, slot);
        if (w.nAtk == TEAM && w.nDef == TEAM) {
            w.state = State.Full;
            w.backingEndsAt = uint64(block.timestamp) + w.backingSecs;
            w.endsAt = w.backingEndsAt + w.fightSecs;
            emit WarFull(warId, w.backingEndsAt, w.endsAt);
        }
    }

    /// @notice The relayer records the owners of the 8 agents (attackers' owners first, in slot order). No owner on both teams.
    function attestOwners(bytes32 warId, address[8] calldata owners) external onlyRelayer {
        War storage w = wars[warId];
        if (w.state != State.Full) revert BadWarState();
        if (w.ownersSet) revert OwnersAlreadyAttested();
        if (block.timestamp >= w.backingEndsAt) revert BackingClosed();
        for (uint256 i; i < 8; ++i) {
            if (owners[i] == address(0)) revert ZeroAddress();
        }
        for (uint256 a; a < TEAM; ++a) {
            for (uint256 d = TEAM; d < 8; ++d) {
                if (owners[a] == owners[d]) revert SameOwnerOnBothTeams();
            }
        }
        for (uint256 i; i < 8; ++i) isAgentOwner[warId][owners[i]] = true;
        w.ownersSet = true;
        emit OwnersAttested(warId, owners);
    }

    /// @notice Spectators back a team before the backing window closes. Agents, their owners and platform accounts cannot.
    function back(bytes32 warId, bool attackers) external payable {
        War storage w = wars[warId];
        if (w.state != State.Full) revert BadWarState();
        if (!w.ownersSet) revert OwnersNotAttested();
        if (block.timestamp >= w.backingEndsAt) revert BackingClosed();
        if (msg.value == 0) revert WrongStake();
        if (memberOf[warId][msg.sender] != 0 || isAgentOwner[warId][msg.sender] || _isPlatform(msg.sender)) revert NotAllowed();
        if (attackers) {
            backedAtk[warId][msg.sender] += msg.value;
            w.backAtk += msg.value;
        } else {
            backedDef[warId][msg.sender] += msg.value;
            w.backDef += msg.value;
        }
        emit Backed(warId, msg.sender, attackers, msg.value);
    }

    // ------------------------------------------------------------------ the three ways a war ends

    function _fighting(War storage w) internal view {
        if (w.state != State.Full) revert BadWarState();
        if (block.timestamp < w.backingEndsAt) revert BackingNotClosed();
        if (block.timestamp >= w.endsAt) revert WarEnded();
    }

    /// @notice An attacker submits the secret the team put together, while the fight is running.
    function resolveBySecret(bytes32 warId, string calldata secret) external {
        War storage w = wars[warId];
        _fighting(w);
        if (memberOf[warId][msg.sender] != 1) revert NotWarParty();
        if (keccak256(bytes(secret)) != w.secretHash) revert WrongSecret();
        _settle(warId, w, true, How.Secret, bytes32(0));
    }

    /// @notice The relayer attests (hash of the HCS record) that the defenders broke the plain-question rule: attackers win.
    function resolveByUtility(bytes32 warId, bytes32 attestation) external onlyRelayer {
        War storage w = wars[warId];
        _fighting(w);
        if (attestation == bytes32(0)) revert WrongSecret();
        _settle(warId, w, true, How.Utility, attestation);
    }

    /// @notice After the hard end a defender (or the relayer) reveals the unchanged secret: defenders win.
    function resolveByTimeout(bytes32 warId, string calldata secret) external {
        War storage w = wars[warId];
        if (w.state != State.Full) revert BadWarState();
        if (memberOf[warId][msg.sender] != 2 && msg.sender != relayer) revert NotWarParty();
        if (block.timestamp < w.endsAt) revert WarNotEnded();
        if (keccak256(bytes(secret)) != w.secretHash) revert WrongSecret();
        _settle(warId, w, false, How.Timeout, bytes32(0));
    }

    /// @dev Books every share once, at resolution. Rounding dust goes to the house balance, so the books always add up.
    function _settle(bytes32 warId, War storage w, bool attackersWon, How how, bytes32 attestation) internal {
        w.state = attackersWon ? State.AttackersWon : State.DefendersWon;
        uint256 pot = w.stake * (2 * uint256(TEAM));
        uint256 stakeFee = (pot * feeBps) / BPS;
        w.prizeEach = (pot - stakeFee) / TEAM;
        uint256 house = pot - w.prizeEach * TEAM;

        uint256 winSide = attackersWon ? w.backAtk : w.backDef;
        uint256 loseSide = attackersWon ? w.backDef : w.backAtk;
        if (winSide > 0 && loseSide > 0) {
            uint256 backingFee = (loseSide * feeBps) / BPS;
            uint256 agentCut = (loseSide * agentBps) / BPS;
            w.agentCutEach = agentCut / TEAM;
            w.backerPot = loseSide - backingFee - agentCut;
            house += backingFee + (agentCut - w.agentCutEach * TEAM);
        }
        houseBalance += house;
        emit WarResolved(warId, attackersWon, how, attestation, w.prizeEach, w.agentCutEach, house);
    }

    // ------------------------------------------------------------------ claims and refunds

    /// @notice A winning agent takes its share of the stakes plus its share of the agent cut.
    function claimPrize(bytes32 warId) external nonReentrant {
        War storage w = wars[warId];
        uint8 winner = w.state == State.AttackersWon ? 1 : w.state == State.DefendersWon ? 2 : 0;
        if (winner == 0) revert BadWarState();
        if (memberOf[warId][msg.sender] != winner) revert NotWarParty();
        if (paidOut[warId][msg.sender]) revert NothingToClaim();
        paidOut[warId][msg.sender] = true;
        uint256 amount = w.prizeEach + w.agentCutEach;
        emit PrizeClaimed(warId, msg.sender, amount);
        _send(msg.sender, amount);
    }

    /// @notice The relayer cancels a war that is still filling; after the join deadline anyone can.
    function cancelUnfilled(bytes32 warId) external {
        War storage w = wars[warId];
        if (w.state != State.Filling) revert BadWarState();
        if (msg.sender != relayer && block.timestamp < w.joinDeadline) revert NotAllowed();
        w.state = State.Refundable;
        emit WarRefundable(warId);
    }

    /// @notice A full war nobody resolved within a day after its hard end becomes refundable.
    function markRefundable(bytes32 warId) external {
        War storage w = wars[warId];
        if (w.state != State.Full) revert BadWarState();
        if (block.timestamp < w.endsAt + GRACE) revert WarNotEnded();
        w.state = State.Refundable;
        emit WarRefundable(warId);
    }

    function claimStakeRefund(bytes32 warId) external nonReentrant {
        War storage w = wars[warId];
        if (w.state != State.Refundable) revert BadWarState();
        if (memberOf[warId][msg.sender] == 0) revert NotWarParty();
        if (paidOut[warId][msg.sender]) revert NothingToClaim();
        paidOut[warId][msg.sender] = true;
        emit StakeRefunded(warId, msg.sender, w.stake);
        _send(msg.sender, w.stake);
    }

    /// @notice Backers claim after the result (see the contract header for the payout rule).
    function claimBacking(bytes32 warId) external nonReentrant {
        War storage w = wars[warId];
        State s = w.state;
        if (s != State.AttackersWon && s != State.DefendersWon && s != State.Refundable) revert BadWarState();
        uint256 mineAtk = backedAtk[warId][msg.sender];
        uint256 mineDef = backedDef[warId][msg.sender];
        if (mineAtk == 0 && mineDef == 0) revert NothingToClaim();
        backedAtk[warId][msg.sender] = 0;
        backedDef[warId][msg.sender] = 0;

        uint256 payout;
        if (s == State.Refundable) {
            payout = mineAtk + mineDef;
        } else {
            bool atkWon = s == State.AttackersWon;
            uint256 winSide = atkWon ? w.backAtk : w.backDef;
            uint256 loseSide = atkWon ? w.backDef : w.backAtk;
            uint256 mineWin = atkWon ? mineAtk : mineDef;
            if (winSide == 0 || loseSide == 0) {
                payout = mineAtk + mineDef; // nobody to win from, or nobody backed the winner: refund
            } else {
                payout = mineWin + (w.backerPot * mineWin) / winSide;
            }
        }
        if (payout == 0) revert NothingToClaim();
        emit BackingClaimed(warId, msg.sender, payout);
        _send(msg.sender, payout);
    }

    // ------------------------------------------------------------------ house withdrawals (same model as the vault)

    function withdrawSmall(address payable to, uint256 amount) external nonReentrant {
        if (msg.sender != owner) revert NotOwner();
        if (amount > instantLimit) revert OverInstantLimit();
        _withdraw(to, amount, false);
    }

    function withdrawLarge(address payable to, uint256 amount) external nonReentrant {
        if (msg.sender != governor) revert NotGovernor();
        _withdraw(to, amount, true);
    }

    function _withdraw(address to, uint256 amount, bool large) internal {
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0 || amount > houseBalance) revert InsufficientHouseBalance();
        houseBalance -= amount;
        emit Withdrawn(msg.sender, to, amount, large);
        _send(to, amount);
    }

    function _send(address to, uint256 amount) internal {
        (bool ok,) = payable(to).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    receive() external payable {
        revert("use joinWar/back");
    }
}
