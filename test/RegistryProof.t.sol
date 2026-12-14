// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Registry} from "../src/Registry.sol";
import {PinProof, Payment} from "../src/interfaces/IRegistry.sol";
import {MockVerifier} from "./mocks/MockVerifier.sol";
import {MockEmailVerifier} from "./mocks/MockEmailVerifier.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

abstract contract ProtocolFixture is Test {
    Registry internal registry;
    MockVerifier internal verifier;
    MockEmailVerifier internal email;
    MockUSDC internal usdc;
    uint256 internal constant KEY = 0xabc;
    address internal user;
    PinProof internal proof;
    uint256 internal deadline;

    function setUp() public virtual {
        user = vm.addr(KEY);
        verifier = new MockVerifier(true);
        email = new MockEmailVerifier();
        usdc = new MockUSDC();
        registry = new Registry(address(verifier), address(email), address(usdc));
        deadline = block.timestamp + 2 minutes;
        proof.commitment = 10;
        vm.startPrank(user);
        registry.register(proof, deadline);
        email.setEmailHash(bytes32(uint256(42)));
        vm.stopPrank();
    }
}

contract RegistryProofTest is ProtocolFixture {
    function testRegistrationCannotOverwrite() public {
        vm.expectRevert(Registry.InvalidCredential.selector);
        vm.prank(user);
        registry.register(proof, deadline);
    }

    function testRegistrationFailsWithoutProof() public {
        verifier.setShouldVerify(false);
        vm.expectRevert(Registry.InvalidProof.selector);
        registry.register(proof, deadline);
        assertEq(registry.nextNonce(address(this)), 0);
    }

    function testResetIsSingleUseAndCannotBeSubstituted() public {
        proof.commitment = 11;
        bytes32 challenge = registry.recoveryChallenge(user, 11, deadline);
        email.approve(user, challenge);
        vm.startPrank(user);
        vm.expectRevert(Registry.NotApproved.selector);
        registry.recover(proof, deadline + 1);
        proof.commitment = 12;
        vm.expectRevert(Registry.NotApproved.selector);
        registry.recover(proof, deadline);
        proof.commitment = 11;
        verifier.setShouldVerify(false);
        vm.expectRevert(Registry.InvalidProof.selector);
        registry.recover(proof, deadline);
        assertEq(registry.nextNonce(user), 1);
        verifier.setShouldVerify(true);
        registry.recover(proof, deadline);
        assertEq(registry.commitmentOf(user), 11);
        assertEq(registry.nextNonce(user), 2);
        assertNotEq(registry.recoveryChallenge(user, 11, deadline), challenge);
        vm.expectRevert(Registry.InvalidCredential.selector);
        registry.recover(proof, deadline);
        vm.stopPrank();
    }

    function testBindingChangeCancelsResetEvenAfterRestoration() public {
        proof.commitment = 99;
        email.approve(user, registry.recoveryChallenge(user, 99, deadline));
        vm.startPrank(user);
        email.setEmailHash(bytes32(uint256(45)));
        email.setEmailHash(bytes32(uint256(42)));
        vm.expectRevert(Registry.NotApproved.selector);
        registry.recover(proof, deadline);
        vm.stopPrank();
    }

    function testExpiredResetCannotBeUsed() public {
        proof.commitment = 11;
        email.approve(user, registry.recoveryChallenge(user, 11, deadline));
        vm.warp(deadline);
        vm.expectRevert(Registry.InvalidDeadline.selector);
        vm.prank(user);
        registry.recover(proof, deadline);
    }

    function testUnregisteredCallerCannotUseApprovalForAnotherWallet() public {
        proof.commitment = 11;
        email.approve(user, registry.recoveryChallenge(user, 11, deadline));
        vm.expectRevert(Registry.InvalidCredential.selector);
        registry.recover(proof, deadline);
        assertEq(registry.commitmentOf(user), 10);
    }
}

/// Deliberately non-view double. The Registry's typed view interface must
/// prevent even this implementation from persisting any write during reset.
contract WritingEmailDouble {
    mapping(address => bytes32) public walletToEmailHash;
    mapping(address => uint256) public nonces;
    uint256 public writes;

    function bind(address wallet) external {
        walletToEmailHash[wallet] = bytes32(uint256(1));
    }

    function approved(address, bytes32) external returns (bool) {
        ++writes;
        return true;
    }
}

contract ReadOnlyApprovalTest is ProtocolFixture {
    function testApprovalRunsInStaticContext() public {
        WritingEmailDouble dependency = new WritingEmailDouble();
        Registry target = new Registry(address(verifier), address(dependency), address(usdc));
        dependency.bind(user);
        vm.startPrank(user);
        target.register(proof, deadline);
        proof.commitment = 11;
        vm.expectRevert();
        target.recover{gas: 500000}(proof, deadline);
        vm.stopPrank();
        assertEq(dependency.writes(), 0);
        assertEq(target.nextNonce(user), 1);
        assertEq(target.commitmentOf(user), 10);
    }
}
