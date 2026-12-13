// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IRegistry, Payment, PinProof} from "./interfaces/IRegistry.sol";
import {IERC20} from "openzeppelin-contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "openzeppelin-contracts/token/ERC20/utils/SafeERC20.sol";

/// EIP-7702 executes this code in the payer's context. Never rely on constructor
/// storage in the EOA or accept an arbitrary source account / call target.
contract Delegation {
    using SafeERC20 for IERC20;

    IRegistry public immutable registry;
    address private immutable implementation;
    error DirectCall();
    event Paid(address indexed recipient, address indexed token, uint256 amount, uint256 nonce);

    constructor() {
        registry = IRegistry(msg.sender);
        implementation = address(this);
    }

    receive() external payable {
        if (address(this) == implementation) revert DirectCall();
    }

    function agree(PinProof calldata proof, Payment calldata payment) external {
        if (address(this) == implementation) revert DirectCall();
        // Registry observes the EOA as msg.sender. Reverts roll back nonce consumption.
        registry.authorizePayment(proof, payment);
        IERC20(payment.token).safeTransfer(payment.recipient, payment.amount);
        emit Paid(payment.recipient, payment.token, payment.amount, payment.nonce);
    }
}
