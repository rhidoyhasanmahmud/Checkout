// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ProtocolFixture} from "./RegistryProof.t.sol";
import {Registry} from "../src/Registry.sol";
import {Payment} from "../src/interfaces/IRegistry.sol";
import {Delegation} from "../src/Delegation.sol";

contract DelegationProofTest is ProtocolFixture {
    Payment internal payment;
    Delegation internal payer;

    function setUp() public override {
        super.setUp();
        usdc.mint(user, 10_000);
        payment = Payment(address(usdc), address(0xB0B), 100, 1, deadline);
        payer = Delegation(payable(user));
        vm.signAndAttachDelegation(registry.delegation(), KEY);
        assertEq(address(payer.registry()), address(registry));
    }

    function testDelegatedTransferWithoutFaceLookupAndNoAllowance() public {
        payer.agree(proof, payment);
        assertEq(usdc.balanceOf(payment.recipient), 100);
        assertEq(usdc.balanceOf(user), 9900);
        assertEq(registry.nextNonce(user), 2);
        vm.expectRevert(Registry.InvalidNonce.selector);
        payer.agree(proof, payment);
    }

    function testDirectImplementationCallRejected() public {
        Delegation implementation = Delegation(payable(registry.delegation()));
        vm.expectRevert(Delegation.DirectCall.selector);
        implementation.agree(proof, payment);
        vm.expectRevert(Registry.NotDelegated.selector);
        registry.authorizePayment(proof, payment);
    }

    function testOnlyDelegatedAccountAcceptsNativeDeposits() public {
        vm.deal(address(this), 2);
        (bool accepted,) = payable(user).call{value: 1}("");
        assertTrue(accepted);
        (bool direct,) = payable(registry.delegation()).call{value: 1}("");
        assertFalse(direct);
    }

    function testInvalidProofCannotConsumeNonce() public {
        verifier.setShouldVerify(false);
        vm.expectRevert(Registry.InvalidProof.selector);
        payer.agree(proof, payment);
        assertEq(registry.nextNonce(user), 1);
    }

    function testRevertedTransferRollsBackNonce() public {
        payment.amount = usdc.balanceOf(user) + 1;
        vm.expectRevert();
        payer.agree(proof, payment);
        assertEq(registry.nextNonce(user), 1);
    }

    function testPauseAndResumeCancelExistingProofs() public {
        vm.prank(user);
        registry.setPaused(true);
        vm.expectRevert(Registry.InvalidPayment.selector);
        payer.agree(proof, payment);
        vm.prank(user);
        registry.setPaused(false);
        vm.expectRevert(Registry.InvalidNonce.selector);
        payer.agree(proof, payment);
    }

    function testRejectsInvalidTokenAmountAndRecipient() public {
        payment.amount = 0;
        vm.expectRevert(Registry.InvalidPayment.selector);
        payer.agree(proof, payment);
        payment.amount = 100;
        payment.recipient = address(0);
        vm.expectRevert(Registry.InvalidPayment.selector);
        payer.agree(proof, payment);
        payment.recipient = address(1);
        payment.token = address(registry);
        vm.expectRevert(Registry.InvalidPayment.selector);
        payer.agree(proof, payment);
    }

    function testExpiredAndExcessiveDeadlines() public {
        payment.deadline = block.timestamp + 301;
        vm.expectRevert(Registry.InvalidDeadline.selector);
        payer.agree(proof, payment);
        payment.deadline = block.timestamp;
        vm.expectRevert(Registry.InvalidDeadline.selector);
        payer.agree(proof, payment);
    }
}
