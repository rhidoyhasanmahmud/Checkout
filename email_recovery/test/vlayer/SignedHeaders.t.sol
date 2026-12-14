// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

import {Test} from "forge-std/Test.sol";
import {EmailDomainProver} from "../../src/vlayer/EmailDomainProver.sol";
import {SignedHeaders} from "../../src/vlayer/SignedHeaders.sol";
import {VerifiedEmail, UnverifiedEmail} from "vlayer-0.1.0/EmailProof.sol";

contract SignedHeadersTest is Test {
    EmailDomainProver internal prover;
    bytes32 internal constant CHALLENGE = bytes32(uint256(1));
    bytes32 internal constant BLIND = bytes32(uint256(2));
    string internal constant TEXT = "Checkout reset 0x0000000000000000000000000000000000000000000000000000000000000001";
    string internal constant TAGS =
        "v=1; a=rsa-sha256; d=example.org;\r\n h=To:Subject:\r\n\tFrom; s=fixture; b=fixture";

    function setUp() public {
        prover = new EmailDomainProver();
    }

    // Fixtures isolate header policy after the separate signature verification step.
    function envelope(string memory tags, string memory extra) internal pure returns (bytes memory) {
        return abi.encodePacked(
            "From: test@example.org\r\nSubject: ", TEXT, "\r\n", extra, "DKIM-Signature: ", tags, "\r\n\r\n", TEXT
        );
    }

    function check(string memory tags, string memory extra, bool valid) internal {
        bytes memory raw = envelope(tags, extra);
        VerifiedEmail memory mail = VerifiedEmail("Test@Example.ORG", "", TEXT, TEXT);
        if (!valid) vm.expectRevert(SignedHeaders.InvalidEnvelope.selector);
        bytes32 binding = prover.checkSignedMessage(raw, mail, address(this), CHALLENGE, BLIND);
        if (valid) assertEq(binding, keccak256(abi.encode(address(this), BLIND, "test@example.org")));
    }

    function testFoldedSignedFieldsAndExactDomain() public {
        check(TAGS, "X-Test: test\r\n", true);
    }

    function testRejectPartialBodyAndUncoveredHeaders() public {
        check(string.concat(TAGS, "; l = 0"), "", false);
        check("a=rsa-sha256;d=example.org;h=from:x-subject", "", false);
        check("a=rsa-sha256;d=example.org;h=subject:to", "", false);
        check("a=rsa-sha1;d=example.org;h=subject:from", "", false);
    }

    function testRejectAmbiguousHeadersAndDomain() public {
        check(TAGS, "from: test@example.org\r\n", false);
        check(TAGS, "SUBJECT: other\r\n", false);
        check(TAGS, "DKIM-Signature: other\r\n", false);
        check(string.concat(TAGS, "; d=example.org"), "", false);
        check("d=sub.example.org;h=subject:from;a=rsa-sha256", "", false);
        check("d=example.org.invalid;h=subject:from;a=rsa-sha256", "", false);
    }

    function testExpiredDNSRejectedBeforeCallingPrecompile() public {
        UnverifiedEmail memory original;
        original.verificationData.validUntil = uint64(block.timestamp);
        vm.expectRevert("EmailProof: expired DNS verification");
        prover.main(original, address(this), CHALLENGE, BLIND);
    }
}
