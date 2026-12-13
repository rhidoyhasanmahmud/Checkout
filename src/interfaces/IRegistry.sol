// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

struct PinProof {
    uint256[2] a;
    uint256[2][2] b;
    uint256[2] c;
    uint256 commitment;
    uint256 tag;
}

struct Payment {
    address token;
    address recipient;
    uint256 amount;
    uint256 nonce;
    uint256 deadline;
}

interface IRegistry {
    function authorizePayment(PinProof calldata proof, Payment calldata payment) external;
}
