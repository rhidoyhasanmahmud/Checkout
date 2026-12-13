// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

import {Strings} from "@openzeppelin-contracts-5.0.1/utils/Strings.sol";
import {Proof} from "vlayer-0.1.0/Proof.sol";
import {Prover} from "vlayer-0.1.0/Prover.sol";
import {VerifiedEmail, UnverifiedEmail, EmailProofLib} from "vlayer-0.1.0/EmailProof.sol";

contract EmailDomainProver is Prover {
    using EmailProofLib for UnverifiedEmail;

    function main(UnverifiedEmail calldata raw, address wallet, bytes32 challenge, bytes32 blind)
        external
        view
        returns (Proof memory, address, bytes32, bytes32)
    {
        VerifiedEmail memory email = raw.verify();
        bytes32 binding = checkMessage(email, wallet, challenge, blind);
        return (proof(), wallet, binding, challenge);
    }

    // Exact ASCII message in the subject AND plain-text body. The email service
    // must validate DKIM coverage, sender alignment and the entire body.
    function checkMessage(VerifiedEmail memory email, address wallet, bytes32 challenge, bytes32 blind)
        public
        pure
        returns (bytes32)
    {
        require(wallet != address(0) && challenge != 0 && blind != 0, "empty recovery field");
        string memory text = string.concat("Checkout reset ", Strings.toHexString(uint256(challenge), 32));
        require(keccak256(bytes(email.subject)) == keccak256(bytes(text)), "incorrect subject");
        bytes32 body = keccak256(bytes(email.body));
        require(
            body == keccak256(bytes(text)) || body == keccak256(bytes(string.concat(text, "\n")))
                || body == keccak256(bytes(string.concat(text, "\r\n"))),
            "incorrect body"
        );
        bytes memory sender = bytes(email.from);
        require(sender.length != 0, "empty sender");
        for (uint256 i; i < sender.length; ++i) {
            uint8 c = uint8(sender[i]);
            require(c > 32 && c < 127, "invalid mailbox");
            if (c >= 65 && c <= 90) sender[i] = bytes1(c + 32);
        }
        return keccak256(abi.encode(wallet, blind, string(sender)));
    }
}
