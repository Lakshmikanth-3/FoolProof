// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Smoke} from "./Smoke.sol";

contract SmokeTest {
    Smoke internal smoke;

    function setUp() public {
        smoke = new Smoke();
    }

    function test_HashMatchesKeccak() public view {
        require(smoke.hashSecret("FP-00") == keccak256(bytes("FP-00")), "hash mismatch");
    }

    function test_DifferentSecretsDiffer() public view {
        require(smoke.hashSecret("a") != smoke.hashSecret("b"), "collision");
    }
}
