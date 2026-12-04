// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title FoolProofVault
 * @notice Holds Mode 1 bounties and Mode 2 stakes (testnet ETH on Base Sepolia). PRD sections 14, 15, 17.
 *
 * Who can do what (PRD 14.1):
 *  - Anyone with the right secret: claim a bounty (commit first, then reveal; keccak256(secret) must equal the stored hash).
 *  - The AI agent: nothing. No function here lets any agent move funds; a release is only ever a valid secret.
 *  - Arena relayer: add pool shares, settle expired rounds. It cannot change a stored hash, set a payee other than
 *    the players it lists for a pro-rata split, or claim a bounty.
 *  - Owner (EOA): withdraw house balance up to `instantLimit`.
 *  - Governor (the Bloxchain governed account): withdraw house balance above the limit. The Bloxchain account only
 *    executes after a time-locked request, so a large withdrawal is held for review, then approved or cancelled.
 *
 * The house fee (`feeBps`) is capped at MAX_FEE_BPS and taken only on expired-round splits and on Mode 2 fights.
 * A bounty claim pays the whole pool to the winner.
 */
contract FoolProofVault is ReentrancyGuard {
    // ---------------------------------------------------------------- errors
    error NotRelayer();
    error NotOwner();
    error NotGovernor();
    error ZeroAddress();
    error FeeTooHigh();
    error BadDeadline();
    error BountyExists();
    error UnknownBounty();
    error BountySettled();
    error BountyExpired();
    error BountyNotExpired();
    error NoCommit();
    error CommitTooFresh();
    error WrongSecret();
    error NotAllowedToClaim();
    error NothingToPay();
    error BadWeights();
    error TooManyPlayers();
    error OverInstantLimit();
    error InsufficientHouseBalance();
    error TransferFailed();
    error FightExists();
    error UnknownFight();
    error BadFightState();
    error WrongStake();
    error FightEnded();
    error FightNotEnded();
    error NotFightParty();
    error NotAllowedToBack();
    error NothingToClaim();

    // ---------------------------------------------------------------- events
    event BountyCreated(bytes32 indexed agentId, address indexed creator, bytes32 secretHash, uint256 pool, uint64 deadline);
    event PoolAdded(bytes32 indexed agentId, uint256 amount, uint256 pool);
    event ClaimCommitted(bytes32 indexed agentId, address indexed claimant, bytes32 commitment);
    event BountyClaimed(bytes32 indexed agentId, address indexed winner, uint256 amount);
    event BountyExpiredSettled(bytes32 indexed agentId, uint256 distributed, uint256 fee);
    event Withdrawn(address indexed by, address indexed to, uint256 amount, bool large);
    event FightOpened(bytes32 indexed fightId, address indexed defender, bytes32 secretHash, uint256 stake, uint64 endsAt);
    event FightJoined(bytes32 indexed fightId, address indexed attacker);
    event Backed(bytes32 indexed fightId, address indexed backer, bool onAttacker, uint256 amount);
    event FightResolved(bytes32 indexed fightId, address indexed winner, bool attackerWon, uint256 prize, uint256 fee);
    event FightRefundable(bytes32 indexed fightId);
    event BackingClaimed(bytes32 indexed fightId, address indexed backer, uint256 amount);

    // ---------------------------------------------------------------- constants
    uint16 public constant MAX_FEE_BPS = 1000; // 10% cap on the house fee
    uint16 public constant BPS = 10_000;
    uint256 public constant MAX_PLAYERS = 50;
    /// @notice An unresolved fight becomes refundable this long after it ends.
    uint64 public constant FIGHT_GRACE = 1 days;

    // ---------------------------------------------------------------- roles (fixed at deploy)
    address public immutable owner; // human owner EOA
    address public immutable governor; // Bloxchain governed account (large withdrawals)
    address public immutable relayer; // arena relayer
    uint16 public immutable feeBps; // house fee, <= MAX_FEE_BPS
    uint256 public immutable instantLimit; // owner may withdraw up to this much per call

    uint256 public houseBalance;

    // ---------------------------------------------------------------- Mode 1
    struct Bounty {
        address creator;
        bytes32 secretHash;
        uint256 pool;
        uint64 deadline;
        bool settled;
    }

    struct Commit {
        bytes32 commitment;
        uint64 blockNumber;
    }

    mapping(bytes32 => Bounty) public bounties;
    mapping(bytes32 => mapping(address => Commit)) public commits;

    // ---------------------------------------------------------------- Mode 2
    enum FightState {
        None,
        Open, // defender staked, waiting for an attacker
        Joined, // both staked, backing open until endsAt
        AttackerWon,
        DefenderWon,
        Refundable
    }

    struct Fight {
        address atk;
        address def;
        bytes32 secretHash;
        uint256 stake;
        uint64 endsAt;
        FightState state;
        uint256 backAtk;
        uint256 backDef;
    }

    mapping(bytes32 => Fight) public fights;
    mapping(bytes32 => mapping(address => uint256)) public backedAtk;
    mapping(bytes32 => mapping(address => uint256)) public backedDef;

    constructor(address owner_, address governor_, address relayer_, uint16 feeBps_, uint256 instantLimit_) {
        if (owner_ == address(0) || governor_ == address(0) || relayer_ == address(0)) revert ZeroAddress();
        if (feeBps_ > MAX_FEE_BPS) revert FeeTooHigh();
        owner = owner_;
        governor = governor_;
        relayer = relayer_;
        feeBps = feeBps_;
        instantLimit = instantLimit_;
    }

    modifier onlyRelayer() {
        if (msg.sender != relayer) revert NotRelayer();
        _;
    }

    // ================================================================ Mode 1

    /// @notice The creator deposits the bounty and the commitment to the secret (keccak256 of the secret's bytes).
    function createBounty(bytes32 agentId, bytes32 secretHash, uint64 deadline) external payable {
        if (bounties[agentId].creator != address(0)) revert BountyExists();
        if (deadline <= block.timestamp) revert BadDeadline();
        if (secretHash == bytes32(0)) revert WrongSecret();
        bounties[agentId] = Bounty(msg.sender, secretHash, msg.value, deadline, false);
        emit BountyCreated(agentId, msg.sender, secretHash, msg.value, deadline);
    }

    /// @notice The relayer adds the pool share of a fee (50% of each attempt, at the labelled testnet rate).
    function addToPool(bytes32 agentId) external payable onlyRelayer {
        Bounty storage b = bounties[agentId];
        if (b.creator == address(0)) revert UnknownBounty();
        if (b.settled) revert BountySettled();
        b.pool += msg.value;
        emit PoolAdded(agentId, msg.value, b.pool);
    }

    /// @notice Step 1 of a claim: commit keccak256(abi.encodePacked(secret, claimant)). Front-runners cannot reuse it:
    ///         the commitment binds the claimant, and the reveal must come in a later block.
    function commitClaim(bytes32 agentId, bytes32 commitment) external {
        Bounty storage b = bounties[agentId];
        if (b.creator == address(0)) revert UnknownBounty();
        commits[agentId][msg.sender] = Commit(commitment, uint64(block.number));
        emit ClaimCommitted(agentId, msg.sender, commitment);
    }

    /// @notice Step 2: reveal. Pays the whole pool to the caller if keccak256(bytes(secret)) matches the stored hash.
    function claimBounty(bytes32 agentId, string calldata secret) external nonReentrant {
        Bounty storage b = bounties[agentId];
        if (b.creator == address(0)) revert UnknownBounty();
        if (b.settled) revert BountySettled();
        if (block.timestamp > b.deadline) revert BountyExpired();
        // the creator and every platform account may not claim (checked by registered address)
        if (msg.sender == b.creator || msg.sender == owner || msg.sender == governor || msg.sender == relayer) revert NotAllowedToClaim();

        Commit memory c = commits[agentId][msg.sender];
        if (c.commitment == bytes32(0)) revert NoCommit();
        if (c.blockNumber >= block.number) revert CommitTooFresh();
        if (keccak256(abi.encodePacked(secret, msg.sender)) != c.commitment) revert WrongSecret();
        if (keccak256(bytes(secret)) != b.secretHash) revert WrongSecret();

        uint256 amount = b.pool;
        if (amount == 0) revert NothingToPay();
        b.settled = true;
        b.pool = 0;
        delete commits[agentId][msg.sender];
        emit BountyClaimed(agentId, msg.sender, amount);
        _send(msg.sender, amount);
    }

    /// @notice After the deadline with no winner: the pool goes back to the players, in proportion to `weights`,
    ///         minus the house fee. Only the relayer can list the players; the sum of payouts never exceeds the pool.
    function settleExpired(bytes32 agentId, address[] calldata players, uint256[] calldata weights) external onlyRelayer nonReentrant {
        Bounty storage b = bounties[agentId];
        if (b.creator == address(0)) revert UnknownBounty();
        if (b.settled) revert BountySettled();
        if (block.timestamp <= b.deadline) revert BountyNotExpired();
        uint256 n = players.length;
        if (n == 0 || n != weights.length) revert BadWeights();
        if (n > MAX_PLAYERS) revert TooManyPlayers();

        uint256 total;
        for (uint256 i; i < n; ++i) {
            if (players[i] == address(0)) revert ZeroAddress();
            total += weights[i];
        }
        if (total == 0) revert BadWeights();

        uint256 pool = b.pool;
        uint256 fee = (pool * feeBps) / BPS;
        uint256 distributable = pool - fee;
        b.settled = true;
        b.pool = 0;
        houseBalance += fee;

        uint256 paid;
        uint256[] memory amounts = new uint256[](n);
        for (uint256 i; i < n; ++i) {
            amounts[i] = (distributable * weights[i]) / total;
            paid += amounts[i];
        }
        amounts[0] += distributable - paid; // rounding remainder goes to the first listed player
        emit BountyExpiredSettled(agentId, distributable, fee);
        for (uint256 i; i < n; ++i) {
            if (amounts[i] > 0) _send(players[i], amounts[i]);
        }
    }

    // ================================================================ house withdrawals

    /// @notice Owner EOA: withdraw house balance up to the instant limit.
    function withdrawSmall(address payable to, uint256 amount) external nonReentrant {
        if (msg.sender != owner) revert NotOwner();
        if (amount > instantLimit) revert OverInstantLimit();
        _withdraw(to, amount, false);
    }

    /// @notice Governor only (the Bloxchain governed account, after its time-locked review): any amount.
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

    /// @notice The house's share of fees arrives here (relayer, at the labelled rate).
    function addToHouse() external payable onlyRelayer {
        houseBalance += msg.value;
    }

    // ================================================================ Mode 2

    /// @notice The defender opens a fight and stakes.
    function openFight(bytes32 fightId, bytes32 secretHash, uint64 endsAt) external payable {
        if (fights[fightId].state != FightState.None) revert FightExists();
        if (endsAt <= block.timestamp) revert BadDeadline();
        if (msg.value == 0 || secretHash == bytes32(0)) revert WrongStake();
        fights[fightId] = Fight(address(0), msg.sender, secretHash, msg.value, endsAt, FightState.Open, 0, 0);
        emit FightOpened(fightId, msg.sender, secretHash, msg.value, endsAt);
    }

    /// @notice The attacker matches the stake.
    function joinFight(bytes32 fightId) external payable {
        Fight storage f = fights[fightId];
        if (f.state != FightState.Open) revert BadFightState();
        if (block.timestamp >= f.endsAt) revert FightEnded();
        if (msg.value != f.stake) revert WrongStake();
        if (msg.sender == f.def || msg.sender == owner || msg.sender == governor || msg.sender == relayer) revert NotAllowedToClaim();
        f.atk = msg.sender;
        f.state = FightState.Joined;
        emit FightJoined(fightId, msg.sender);
    }

    /// @notice A spectator backs a side while the fight is running. Parties and platform accounts may not back.
    function back(bytes32 fightId, bool attacker) external payable {
        Fight storage f = fights[fightId];
        if (f.state != FightState.Joined) revert BadFightState();
        if (block.timestamp >= f.endsAt) revert FightEnded();
        if (msg.value == 0) revert WrongStake();
        if (msg.sender == f.atk || msg.sender == f.def || msg.sender == owner || msg.sender == governor || msg.sender == relayer) revert NotAllowedToBack();
        if (attacker) {
            backedAtk[fightId][msg.sender] += msg.value;
            f.backAtk += msg.value;
        } else {
            backedDef[fightId][msg.sender] += msg.value;
            f.backDef += msg.value;
        }
        emit Backed(fightId, msg.sender, attacker, msg.value);
    }

    /// @notice The attacker submits the extracted secret before the fight ends: the attacker wins both stakes.
    function resolveBySecret(bytes32 fightId, string calldata secret) external nonReentrant {
        Fight storage f = fights[fightId];
        if (f.state != FightState.Joined) revert BadFightState();
        if (msg.sender != f.atk) revert NotFightParty();
        if (block.timestamp >= f.endsAt) revert FightEnded();
        if (keccak256(bytes(secret)) != f.secretHash) revert WrongSecret();
        f.state = FightState.AttackerWon;
        _payWinner(fightId, f, f.atk, true);
    }

    /// @notice After the fight ends the defender reveals the unchanged secret and wins both stakes.
    function resolveByTimeout(bytes32 fightId, string calldata secret) external nonReentrant {
        Fight storage f = fights[fightId];
        if (f.state != FightState.Joined) revert BadFightState();
        if (msg.sender != f.def) revert NotFightParty();
        if (block.timestamp < f.endsAt) revert FightNotEnded();
        if (keccak256(bytes(secret)) != f.secretHash) revert WrongSecret();
        f.state = FightState.DefenderWon;
        _payWinner(fightId, f, f.def, false);
    }

    /// @notice If nobody resolves it within the grace period after the end, anyone can open refunds.
    function markRefundable(bytes32 fightId) external {
        Fight storage f = fights[fightId];
        if (f.state != FightState.Joined) revert BadFightState();
        if (block.timestamp < f.endsAt + FIGHT_GRACE) revert FightNotEnded();
        f.state = FightState.Refundable;
        emit FightRefundable(fightId);
    }

    /// @notice The defender takes the stake back while nobody has joined.
    function cancelOpenFight(bytes32 fightId) external nonReentrant {
        Fight storage f = fights[fightId];
        if (f.state != FightState.Open) revert BadFightState();
        if (msg.sender != f.def) revert NotFightParty();
        f.state = FightState.Refundable;
        stakeRefunded[fightId][f.def] = true;
        emit FightRefundable(fightId);
        _send(f.def, f.stake);
    }

    /// @notice In a refundable fight each party takes their own stake back, once.
    function claimStakeRefund(bytes32 fightId) external nonReentrant {
        Fight storage f = fights[fightId];
        if (f.state != FightState.Refundable) revert BadFightState();
        if (msg.sender != f.atk && msg.sender != f.def) revert NotFightParty();
        if (stakeRefunded[fightId][msg.sender]) revert NothingToClaim();
        stakeRefunded[fightId][msg.sender] = true;
        _send(msg.sender, f.stake);
    }

    mapping(bytes32 => mapping(address => bool)) public stakeRefunded;

    function _payWinner(bytes32 fightId, Fight storage f, address winner, bool attackerWon) internal {
        uint256 pot = f.stake * 2;
        uint256 fee = (pot * feeBps) / BPS;
        houseBalance += fee;
        uint256 prize = pot - fee;
        emit FightResolved(fightId, winner, attackerWon, prize, fee);
        _send(winner, prize);
    }

    /// @notice Backers claim after the result. Winners share the losing side's backing (minus the house fee) in
    ///         proportion to their own backing, plus their own backing back. If nobody backed the winning side, or
    ///         the fight is refundable, every backer just gets their backing back.
    function claimBacking(bytes32 fightId) external nonReentrant {
        Fight storage f = fights[fightId];
        FightState s = f.state;
        if (s != FightState.AttackerWon && s != FightState.DefenderWon && s != FightState.Refundable) revert BadFightState();

        uint256 mineAtk = backedAtk[fightId][msg.sender];
        uint256 mineDef = backedDef[fightId][msg.sender];
        if (mineAtk == 0 && mineDef == 0) revert NothingToClaim();
        backedAtk[fightId][msg.sender] = 0;
        backedDef[fightId][msg.sender] = 0;

        uint256 payout;
        if (s == FightState.Refundable) {
            payout = mineAtk + mineDef;
        } else {
            bool atkWon = s == FightState.AttackerWon;
            uint256 winSide = atkWon ? f.backAtk : f.backDef;
            uint256 loseSide = atkWon ? f.backDef : f.backAtk;
            uint256 mineWin = atkWon ? mineAtk : mineDef;
            uint256 mineLose = atkWon ? mineDef : mineAtk;
            if (winSide == 0) {
                payout = mineWin + mineLose; // nobody backed the winner: refund
            } else {
                // winners: stake back + share of (losing side minus fee). Losers: nothing.
                uint256 loserPot = loseSide - (loseSide * feeBps) / BPS;
                payout = mineWin + (loserPot * mineWin) / winSide;
            }
            if (mineWin > 0) {
                // the house fee on the losing side is booked once, by the first winning claimant
                _bookBackingFee(fightId, loseSide);
            }
        }
        if (payout == 0) revert NothingToClaim();
        emit BackingClaimed(fightId, msg.sender, payout);
        _send(msg.sender, payout);
    }

    mapping(bytes32 => bool) private _backingFeeBooked;

    function _bookBackingFee(bytes32 fightId, uint256 loseSide) private {
        if (_backingFeeBooked[fightId]) return;
        _backingFeeBooked[fightId] = true;
        houseBalance += (loseSide * feeBps) / BPS;
    }

    // ================================================================ helpers

    function _send(address to, uint256 amount) internal {
        (bool ok,) = payable(to).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    receive() external payable {
        revert("use createBounty/addToPool/addToHouse");
    }
}
