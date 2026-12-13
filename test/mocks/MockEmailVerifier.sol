// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

// Test double for the email proof boundary. Never used by DeployAll.
contract MockEmailVerifier {
    mapping(address => bytes32) public walletToEmailHash;
    mapping(address => uint256) public nonces;
    mapping(address => mapping(bytes32 => bool)) public approved;

    function setEmailHash(bytes32 binding) external {
        walletToEmailHash[msg.sender] = binding;
        ++nonces[msg.sender];
    }

    function approve(address wallet, bytes32 challenge) external {
        approved[wallet][challenge] = true;
    }
}
