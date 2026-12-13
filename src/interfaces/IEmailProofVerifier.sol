// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IEmailDomainVerifier {
    function walletToEmailHash(address wallet) external view returns (bytes32);
    function nonces(address wallet) external view returns (uint256);
    function approved(address wallet, bytes32 challenge) external view returns (bool);
}
