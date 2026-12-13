// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IVerifier} from "./interfaces/IVerifier.sol";
import {IEmailDomainVerifier} from "./interfaces/IEmailProofVerifier.sol";
import {IRegistry, PinProof, Payment} from "./interfaces/IRegistry.sol";
import {Delegation} from "./Delegation.sol";

contract Registry is IRegistry {
    IVerifier public immutable zkVerifier;
    IEmailDomainVerifier public immutable emailVerifier;
    address public immutable delegation;
    address public immutable token;
    uint256 public constant PAYMENT_WINDOW = 5 minutes;
    uint256 public constant RESET_WINDOW = 15 minutes;
    bytes32 private constant DOMAIN = keccak256("Checkout.v2");
    enum Action {
        Register,
        Pay,
        Reset
    }

    mapping(address => uint256) public commitmentOf;
    mapping(address => uint256) public nextNonce;
    mapping(address => bool) public paused;

    error InvalidConfiguration();
    error InvalidCredential();
    error InvalidProof();
    error InvalidNonce();
    error InvalidDeadline();
    error InvalidPayment();
    error NotDelegated();
    error NotApproved();
    event Registered(address indexed wallet);
    event Reset(address indexed wallet, bytes32 indexed challenge);
    event PauseChanged(address indexed wallet, bool paused, uint256 nextNonce);

    constructor(address verifier, address email, address paymentToken) {
        if (verifier.code.length == 0 || email.code.length == 0 || paymentToken.code.length == 0) {
            revert InvalidConfiguration();
        }
        zkVerifier = IVerifier(verifier);
        emailVerifier = IEmailDomainVerifier(email);
        token = paymentToken;
        delegation = address(new Delegation());
    }

    // Registration and reset require an owner transaction. A proof alone
    // cannot register someone else's address or authorize an email reset.
    function register(PinProof calldata proof, uint256 deadline) external {
        if (commitmentOf[msg.sender] != 0) revert InvalidCredential();
        _checkDeadline(deadline, RESET_WINDOW);
        _verify(proof, credentialDigest(msg.sender, false, deadline));
        commitmentOf[msg.sender] = proof.commitment;
        emit Registered(msg.sender);
    }

    function recover(PinProof calldata proof, uint256 deadline) external {
        uint256 current = commitmentOf[msg.sender];
        if (current == 0 || current == proof.commitment) revert InvalidCredential();
        _checkDeadline(deadline, RESET_WINDOW);
        bytes32 challenge = recoveryChallenge(msg.sender, proof.commitment, deadline);
        if (emailVerifier.walletToEmailHash(msg.sender) == bytes32(0) || !emailVerifier.approved(msg.sender, challenge))
        revert NotApproved();
        _verify(proof, credentialDigest(msg.sender, true, deadline));
        commitmentOf[msg.sender] = proof.commitment;
        emit Reset(msg.sender, challenge);
    }

    /// Pausing or resuming invalidates every pending payment and reset.
    /// Clearing the EIP-7702 designation itself requires an owner authorization.
    function setPaused(bool value) external {
        if (commitmentOf[msg.sender] == 0) revert InvalidCredential();
        paused[msg.sender] = value;
        emit PauseChanged(msg.sender, value, ++nextNonce[msg.sender]);
    }

    function authorizePayment(PinProof calldata proof, Payment calldata payment) external {
        if (msg.sender.codehash != keccak256(abi.encodePacked(hex"ef0100", delegation))) {
            revert NotDelegated();
        }
        if (
            paused[msg.sender] || payment.token != token || payment.amount == 0 || payment.recipient == address(0)
                || payment.recipient == msg.sender
        ) revert InvalidPayment();
        if (payment.nonce != nextNonce[msg.sender]) revert InvalidNonce();
        if (commitmentOf[msg.sender] != proof.commitment) revert InvalidCredential();
        _checkDeadline(payment.deadline, PAYMENT_WINDOW);
        _verify(proof, paymentDigest(msg.sender, payment));
    }

    function paymentDigest(address wallet, Payment calldata payment) public view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN, block.chainid, address(this), delegation, wallet, Action.Pay, payment));
    }

    function credentialDigest(address wallet, bool reset, uint256 deadline) public view returns (bytes32) {
        return keccak256(
            abi.encode(
                DOMAIN,
                block.chainid,
                address(this),
                delegation,
                wallet,
                reset ? Action.Reset : Action.Register,
                nextNonce[wallet],
                deadline
            )
        );
    }

    function recoveryChallenge(address wallet, uint256 replacement, uint256 deadline) public view returns (bytes32) {
        return keccak256(
            abi.encode(
                credentialDigest(wallet, true, deadline),
                commitmentOf[wallet],
                replacement,
                address(emailVerifier),
                emailVerifier.walletToEmailHash(wallet),
                emailVerifier.nonces(wallet)
            )
        );
    }

    function _checkDeadline(uint256 deadline, uint256 window) private view {
        if (deadline <= block.timestamp || deadline > block.timestamp + window) revert InvalidDeadline();
    }

    function _verify(PinProof calldata proof, bytes32 digest) private {
        if (proof.commitment == 0) revert InvalidCredential();
        uint256[5] memory signals = [
            proof.commitment,
            proof.tag,
            uint256(uint160(msg.sender)),
            uint256(uint128(uint256(digest))),
            uint256(digest) >> 128
        ];
        if (!zkVerifier.verifyProof(proof.a, proof.b, proof.c, signals)) revert InvalidProof();
        ++nextNonce[msg.sender];
    }
}
