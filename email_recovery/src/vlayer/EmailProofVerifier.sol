// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

import {EmailDomainProver} from "./EmailDomainProver.sol";
import {Proof, ProofLib} from "vlayer-0.1.0/Proof.sol";
import {CallAssumptionsLib} from "vlayer-0.1.0/CallAssumptions.sol";
import {ProofMode} from "vlayer-0.1.0/Seal.sol";
import {Verifier} from "vlayer-0.1.0/Verifier.sol";

contract EmailDomainVerifier is Verifier {
    address public immutable prover;
    address private immutable expectedVerifier;
    mapping(address => bytes32) public walletToEmailHash;
    mapping(address => uint256) public nonces;
    mapping(address => mapping(bytes32 => bool)) public approved;

    event BindingChanged(address indexed wallet, uint256 version);
    event Approved(address indexed wallet, bytes32 indexed challenge);
    error InvalidEvidence();
    error InvalidBinding();

    constructor(address emailProver) {
        require(emailProver.code.length != 0, "missing prover");
        prover = emailProver;
        expectedVerifier = address(verifier);
    }

    // Only the wallet can change its binding. Version changes invalidate
    // previously approved challenges even after restoring an old binding.
    function setEmailHash(bytes32 binding) external {
        if (binding == bytes32(0)) revert InvalidBinding();
        walletToEmailHash[msg.sender] = binding;
        emit BindingChanged(msg.sender, ++nonces[msg.sender]);
    }

    function verify(Proof calldata evidence, address wallet, bytes32 binding, bytes32 challenge) external {
        // vlayer's testnet router also accepts test seals. Reject those before routing
        // and refuse any replacement the inherited test-only setter might install.
        if (
            evidence.seal.mode != ProofMode.GROTH16 || address(verifier) != expectedVerifier
                || expectedVerifier.code.length == 0 || challenge == 0 || approved[wallet][challenge]
                || evidence.length
                    != ProofLib.PROOF_ENCODING_LENGTH + CallAssumptionsLib.CALL_ASSUMPTIONS_ENCODING_LENGTH + 3 * 32
        ) revert InvalidEvidence();
        if (binding == 0 || walletToEmailHash[wallet] != binding) revert InvalidBinding();
        _verify(prover, EmailDomainProver.main.selector);
        // Only the current Registry nonce + credential + binding version can redeem this.
        approved[wallet][challenge] = true;
        emit Approved(wallet, challenge);
    }
}
