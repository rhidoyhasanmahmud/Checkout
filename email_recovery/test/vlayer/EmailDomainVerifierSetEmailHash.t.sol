// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

import {Test} from "forge-std/Test.sol";
import {EmailDomainVerifier} from "../../src/vlayer/EmailProofVerifier.sol";
import {EmailDomainProver} from "../../src/vlayer/EmailDomainProver.sol";
import {Proof} from "vlayer-0.1.0/Proof.sol";
import {ProofMode} from "vlayer-0.1.0/Seal.sol";
import {VerifiedEmail} from "vlayer-0.1.0/EmailProof.sol";

contract EmailEvidenceTest is Test {
    EmailDomainProver private prover;
    EmailDomainVerifier private verifier;

    function setUp() public {
        prover = new EmailDomainProver();
        verifier = new EmailDomainVerifier(address(prover));
    }

    function testOwnerBindingIsVersionedAndIsolated() public {
        bytes32 binding = bytes32(uint256(1));
        verifier.setEmailHash(binding);
        vm.prank(address(12));
        verifier.setEmailHash(bytes32(uint256(2)));
        assertEq(verifier.walletToEmailHash(address(this)), binding);
        verifier.setEmailHash(binding);
        assertEq(verifier.nonces(address(this)), 2);
    }

    function testFakeSealNeverApproves() public {
        Proof memory p;
        p.seal.mode = ProofMode.FAKE;
        p.length = 800;
        bytes32 binding = bytes32(uint256(1));
        verifier.setEmailHash(binding);
        vm.expectRevert(EmailDomainVerifier.InvalidEvidence.selector);
        verifier.verify(p, address(this), binding, binding);
        assertFalse(verifier.approved(address(this), binding));
    }

    function testExactSubjectAndBody() public {
        bytes32 challenge = bytes32(uint256(1));
        bytes32 blind = bytes32(uint256(3));
        string memory text = "Checkout reset 0x0000000000000000000000000000000000000000000000000000000000000001";
        VerifiedEmail memory email = VerifiedEmail("Test@example.org", "", text, text);
        assertEq(
            prover.checkMessage(email, address(this), challenge, blind),
            keccak256(abi.encode(address(this), blind, "test@example.org"))
        );
        vm.expectRevert("incorrect subject");
        prover.checkMessage(email, address(this), blind, challenge);
        email.body = "other";
        vm.expectRevert("incorrect body");
        prover.checkMessage(email, address(this), challenge, blind);
    }
}
