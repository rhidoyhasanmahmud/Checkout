// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Groth16Verifier} from "../src/verifier.sol";
import {Registry} from "../src/Registry.sol";
import {PinProof} from "../src/interfaces/IRegistry.sol";
import {MockEmailVerifier} from "./mocks/MockEmailVerifier.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract VerifierReturnTest is Test {
    Groth16Verifier private verifier;
    Registry private registry;
    uint256 private constant R = 21888242871839275222246405745257275088548364400416034343698204186575808495617;

    function setUp() public {
        verifier = new Groth16Verifier();
        registry = new Registry(address(verifier), address(new MockEmailVerifier()), address(new MockUSDC()));
    }

    function testEarlyYulReturnIsExactlyAbiFalseAtEveryFieldBoundary() public view {
        PinProof memory p;
        uint256[5] memory signals;
        for (uint256 i; i < signals.length; ++i) {
            signals[i] = R;
            (bool ok, bytes memory result) =
                address(verifier).staticcall(abi.encodeCall(verifier.verifyProof, (p.a, p.b, p.c, signals)));
            assertTrue(ok);
            assertEq(result, abi.encode(false));
            signals[i] = 0;
        }
    }

    function testFalseCannotRegisterOrAdvanceNonce() public {
        PinProof memory p;
        p.commitment = R;
        vm.expectRevert(Registry.InvalidProof.selector);
        registry.register(p, block.timestamp + 1 minutes);
        assertEq(registry.nextNonce(address(this)), 0);
        assertEq(registry.commitmentOf(address(this)), 0);
    }

    function testInvalidPairingReturnsFalseToCaller() public view {
        PinProof memory p;
        uint256[5] memory signals;
        assertFalse(verifier.verifyProof(p.a, p.b, p.c, signals));
    }
}
