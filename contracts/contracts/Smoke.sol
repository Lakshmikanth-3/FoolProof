// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Toolchain check: proves solc + Hardhat Solidity tests run (keccak256 as used by the Vault).
contract Smoke {
    function hashSecret(string calldata secret) external pure returns (bytes32) {
        return keccak256(bytes(secret));
    }
}
