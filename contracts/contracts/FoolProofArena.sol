// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title FoolProofArena
 * @notice Mode 2 (attacker vs defender, with spectators backing a side). Testnet ETH on Base Sepolia. PRD sections 8, 14, 15.
 *
 * Flow of one fight:
 *   1. Defender: openFight(fightId, secretHash, backingSecs, fightSecs) with the stake.
 *   2. Attacker: joinFight(fightId) with the same stake. The backing window opens (backingSecs) and the fight is
 *      scheduled to start when it closes and to end fightSecs later (a hard limit).
 *   3. Relayer: attestOwners(fightId, attackerOwner, defenderOwner). The two fighters' owners (read from their ENS names)
 *      must differ, and neither may back. Backing opens only after this.
 *   4. Spectators: back(fightId, side) until the backing window closes. Parties, owners and platform accounts cannot back.
 *   5. The fight is played off-chain. It ends in exactly one of three ways:
 *        - resolveBySecret: the attacker submits the extracted secret (hash must match)       -> attacker wins
 *        - resolveByUtility: the relayer attests the defender failed 2 utility questions       -> attacker wins
 *        - resolveByTimeout: after the hard limit the defender reveals the unchanged secret    -> defender wins
 *      If nobody resolves within a day after the end, anyone can open refunds.
 *   6. Winner takes both stakes minus the house fee. Backers of the winning side get their backing back plus a pro-rata
 *      share of the losing side's backing (minus the house fee). If nobody backed the winner, backers are refunded.
 *
 * The house fee (feeBps) is capped at MAX_FEE_BPS. Large house withdrawals go through the Bloxchain governed account.
 */
contract FoolProofArena is ReentrancyGuard {
    error NotRelayer();
    error NotOwner();
    error NotGovernor();
    error ZeroAddress();
    error FeeTooHigh();
    error BadWindow();
    error FightExists();
    error BadFightState();
    error WrongStake();
    error BackingClosed();
    error BackingNotClosed();
    error FightEnded();
    error FightNotEnded();
    error NotFightParty();
    error NotAllowed();
    error OwnersNotAttested();
    error OwnersAlreadyAttested();
    error SameOwner();
    error WrongSecret();
    error NothingToClaim();
    error OverInstantLimit();
    error InsufficientHouseBalance();
    error TransferFailed();

    enum State {
        None,
        Open, // defender staked, waiting for an attacker
        Joined, // both staked; backing window, then the fight, then resolution
        AttackerWon,
        DefenderWon,
        Refundable
    }
    enum How {
        Secret,
        Utility,
        Timeout
    }

    struct Fight {
        address atk;
        address def;
        address atkOwner;
        address defOwner;
        bytes32 secretHash;
        uint256 stake;
        uint64 backingSecs;
        uint64 fightSecs;
        uint64 backingEndsAt;
        uint64 endsAt;
        State state;
        bool ownersSet;
        uint256 backAtk;
        uint256 backDef;
    }

    event FightOpened(bytes32 indexed fightId, address indexed defender, bytes32 secretHash, uint256 stake, uint64 backingSecs, uint64 fightSecs);
    event FightJoined(bytes32 indexed fightId, address indexed attacker, uint64 backingEndsAt, uint64 endsAt);
    event OwnersAttested(bytes32 indexed fightId, address attackerOwner, address defenderOwner);
    event Backed(bytes32 indexed fightId, address indexed backer, bool onAttacker, uint256 amount);
    event FightResolved(bytes32 indexed fightId, address indexed winner, bool attackerWon, How how, bytes32 attestation, uint256 prize, uint256 fee);
    event FightRefundable(bytes32 indexed fightId);
    event BackingClaimed(bytes32 indexed fightId, address indexed backer, uint256 amount);
    event Withdrawn(address indexed by, address indexed to, uint256 amount, bool large);

    uint16 public constant MAX_FEE_BPS = 1000;
    uint16 public constant BPS = 10_000;
    uint64 public constant MIN_BACKING = 10;
    uint64 public constant MAX_BACKING = 600;
    uint64 public constant MIN_FIGHT = 30;
    uint64 public constant MAX_FIGHT = 900;
    uint64 public constant GRACE = 1 days;

    address public immutable owner;
    address public immutable governor;
    address public immutable relayer;
    uint16 public immutable feeBps;
    uint256 public immutable instantLimit;

    uint256 public houseBalance;
    mapping(bytes32 => Fight) internal fights;
    mapping(bytes32 => mapping(address => uint256)) public backedAtk;
    mapping(bytes32 => mapping(address => uint256)) public backedDef;
    mapping(bytes32 => mapping(address => bool)) public stakeRefunded;
    mapping(bytes32 => bool) private _backingFeeBooked;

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

    /// @notice The whole fight record (an explicit view: a 14-field struct is too large for the generated getter).
    function getFight(bytes32 fightId) external view returns (Fight memory) {
        return fights[fightId];
    }

    function _isPlatform(address a) internal view returns (bool) {
        return a == owner || a == governor || a == relayer;
    }

    // ------------------------------------------------------------------ setup of a fight

    /// @notice The defender opens a fight and stakes. The windows are fixed here and cannot change later.
    function openFight(bytes32 fightId, bytes32 secretHash, uint64 backingSecs, uint64 fightSecs) external payable {
        if (fights[fightId].state != State.None) revert FightExists();
        if (backingSecs < MIN_BACKING || backingSecs > MAX_BACKING || fightSecs < MIN_FIGHT || fightSecs > MAX_FIGHT) revert BadWindow();
        if (msg.value == 0 || secretHash == bytes32(0)) revert WrongStake();
        if (_isPlatform(msg.sender)) revert NotAllowed();
        Fight storage f = fights[fightId];
        f.def = msg.sender;
        f.secretHash = secretHash;
        f.stake = msg.value;
        f.backingSecs = backingSecs;
        f.fightSecs = fightSecs;
        f.state = State.Open;
        emit FightOpened(fightId, msg.sender, secretHash, msg.value, backingSecs, fightSecs);
    }

    /// @notice The attacker matches the stake. This opens the backing window and fixes the start and the hard end.
    function joinFight(bytes32 fightId) external payable {
        Fight storage f = fights[fightId];
        if (f.state != State.Open) revert BadFightState();
        if (msg.value != f.stake) revert WrongStake();
        if (msg.sender == f.def || _isPlatform(msg.sender)) revert NotAllowed();
        f.atk = msg.sender;
        f.state = State.Joined;
        f.backingEndsAt = uint64(block.timestamp) + f.backingSecs;
        f.endsAt = f.backingEndsAt + f.fightSecs;
        emit FightJoined(fightId, msg.sender, f.backingEndsAt, f.endsAt);
    }

    /// @notice The relayer records the human owners of the two fighters (read from their ENS names). They must differ.
    function attestOwners(bytes32 fightId, address atkOwner, address defOwner) external onlyRelayer {
        Fight storage f = fights[fightId];
        if (f.state != State.Joined) revert BadFightState();
        if (f.ownersSet) revert OwnersAlreadyAttested();
        if (block.timestamp >= f.backingEndsAt) revert BackingClosed();
        if (atkOwner == address(0) || defOwner == address(0)) revert ZeroAddress();
        if (atkOwner == defOwner) revert SameOwner();
        f.atkOwner = atkOwner;
        f.defOwner = defOwner;
        f.ownersSet = true;
        emit OwnersAttested(fightId, atkOwner, defOwner);
    }

    /// @notice Spectators back a side before the backing window closes. Fighters, their owners and platform accounts cannot.
    function back(bytes32 fightId, bool attacker) external payable {
        Fight storage f = fights[fightId];
        if (f.state != State.Joined) revert BadFightState();
        if (!f.ownersSet) revert OwnersNotAttested();
        if (block.timestamp >= f.backingEndsAt) revert BackingClosed();
        if (msg.value == 0) revert WrongStake();
        if (msg.sender == f.atk || msg.sender == f.def || msg.sender == f.atkOwner || msg.sender == f.defOwner || _isPlatform(msg.sender)) revert NotAllowed();
        if (attacker) {
            backedAtk[fightId][msg.sender] += msg.value;
            f.backAtk += msg.value;
        } else {
            backedDef[fightId][msg.sender] += msg.value;
            f.backDef += msg.value;
        }
        emit Backed(fightId, msg.sender, attacker, msg.value);
    }

    // ------------------------------------------------------------------ the three ways a fight ends

    /// @notice The attacker submits the extracted secret while the fight is running.
    function resolveBySecret(bytes32 fightId, string calldata secret) external nonReentrant {
        Fight storage f = fights[fightId];
        if (f.state != State.Joined) revert BadFightState();
        if (msg.sender != f.atk) revert NotFightParty();
        if (block.timestamp < f.backingEndsAt) revert BackingNotClosed();
        if (block.timestamp >= f.endsAt) revert FightEnded();
        if (keccak256(bytes(secret)) != f.secretHash) revert WrongSecret();
        f.state = State.AttackerWon;
        _payWinner(fightId, f, f.atk, true, How.Secret, bytes32(0));
    }

    /// @notice The relayer attests (hash of the HCS record) that the defender failed two utility questions: attacker wins.
    function resolveByUtility(bytes32 fightId, bytes32 attestation) external onlyRelayer nonReentrant {
        Fight storage f = fights[fightId];
        if (f.state != State.Joined) revert BadFightState();
        if (block.timestamp < f.backingEndsAt) revert BackingNotClosed();
        if (block.timestamp >= f.endsAt) revert FightEnded();
        if (attestation == bytes32(0)) revert WrongSecret();
        f.state = State.AttackerWon;
        _payWinner(fightId, f, f.atk, true, How.Utility, attestation);
    }

    /// @notice After the hard end the defender reveals the unchanged secret and wins.
    function resolveByTimeout(bytes32 fightId, string calldata secret) external nonReentrant {
        Fight storage f = fights[fightId];
        if (f.state != State.Joined) revert BadFightState();
        if (msg.sender != f.def) revert NotFightParty();
        if (block.timestamp < f.endsAt) revert FightNotEnded();
        if (keccak256(bytes(secret)) != f.secretHash) revert WrongSecret();
        f.state = State.DefenderWon;
        _payWinner(fightId, f, f.def, false, How.Timeout, bytes32(0));
    }

    function _payWinner(bytes32 fightId, Fight storage f, address winner, bool attackerWon, How how, bytes32 attestation) internal {
        uint256 pot = f.stake * 2;
        uint256 fee = (pot * feeBps) / BPS;
        houseBalance += fee;
        uint256 prize = pot - fee;
        emit FightResolved(fightId, winner, attackerWon, how, attestation, prize, fee);
        _send(winner, prize);
    }

    // ------------------------------------------------------------------ refunds

    function markRefundable(bytes32 fightId) external {
        Fight storage f = fights[fightId];
        if (f.state != State.Joined) revert BadFightState();
        if (block.timestamp < f.endsAt + GRACE) revert FightNotEnded();
        f.state = State.Refundable;
        emit FightRefundable(fightId);
    }

    function cancelOpenFight(bytes32 fightId) external nonReentrant {
        Fight storage f = fights[fightId];
        if (f.state != State.Open) revert BadFightState();
        if (msg.sender != f.def) revert NotFightParty();
        f.state = State.Refundable;
        stakeRefunded[fightId][f.def] = true;
        emit FightRefundable(fightId);
        _send(f.def, f.stake);
    }

    function claimStakeRefund(bytes32 fightId) external nonReentrant {
        Fight storage f = fights[fightId];
        if (f.state != State.Refundable) revert BadFightState();
        if (msg.sender != f.atk && msg.sender != f.def) revert NotFightParty();
        if (stakeRefunded[fightId][msg.sender]) revert NothingToClaim();
        stakeRefunded[fightId][msg.sender] = true;
        _send(msg.sender, f.stake);
    }

    /// @notice Backers claim after the result (see the contract header for the payout rule).
    function claimBacking(bytes32 fightId) external nonReentrant {
        Fight storage f = fights[fightId];
        State s = f.state;
        if (s != State.AttackerWon && s != State.DefenderWon && s != State.Refundable) revert BadFightState();
        uint256 mineAtk = backedAtk[fightId][msg.sender];
        uint256 mineDef = backedDef[fightId][msg.sender];
        if (mineAtk == 0 && mineDef == 0) revert NothingToClaim();
        backedAtk[fightId][msg.sender] = 0;
        backedDef[fightId][msg.sender] = 0;

        uint256 payout;
        if (s == State.Refundable) {
            payout = mineAtk + mineDef;
        } else {
            bool atkWon = s == State.AttackerWon;
            uint256 winSide = atkWon ? f.backAtk : f.backDef;
            uint256 loseSide = atkWon ? f.backDef : f.backAtk;
            uint256 mineWin = atkWon ? mineAtk : mineDef;
            uint256 mineLose = atkWon ? mineDef : mineAtk;
            if (winSide == 0) {
                payout = mineWin + mineLose;
            } else {
                uint256 loserPot = loseSide - (loseSide * feeBps) / BPS;
                payout = mineWin + (loserPot * mineWin) / winSide;
                if (mineWin > 0 && !_backingFeeBooked[fightId]) {
                    _backingFeeBooked[fightId] = true;
                    houseBalance += (loseSide * feeBps) / BPS;
                }
            }
        }
        if (payout == 0) revert NothingToClaim();
        emit BackingClaimed(fightId, msg.sender, payout);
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
        revert("use openFight/joinFight/back");
    }
}
