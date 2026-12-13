pragma circom 2.0.0;

include "../../node_modules/circomlib/circuits/poseidon.circom";
include "../../node_modules/circomlib/circuits/comparators.circom";

// Public signals, in order: commitment, tag, wallet, digestLo, digestHi.
// Solidity reconstructs the full 256-bit operation digest from calldata/state.
template PinVerification() {
    signal input pin;
    signal input deviceSecret;
    signal input wallet;
    signal input digestLo;
    signal input digestHi;
    signal output commitment;
    signal output tag;

    component pinBits = Num2Bits(20);
    pinBits.in <== pin;
    component sixDigits = LessThan(20);
    sixDigits.in[0] <== pin;
    sixDigits.in[1] <== 1000000;
    sixDigits.out === 1;
    component keyBits = Num2Bits(128);
    keyBits.in <== deviceSecret;
    component empty = IsZero();
    empty.in <== deviceSecret;
    empty.out === 0;

    component credential = Poseidon(3);
    credential.inputs[0] <== wallet;
    credential.inputs[1] <== pin;
    credential.inputs[2] <== deviceSecret;
    commitment <== credential.out;

    component operation = Poseidon(4);
    operation.inputs[0] <== commitment;
    operation.inputs[1] <== deviceSecret;
    operation.inputs[2] <== digestLo;
    operation.inputs[3] <== digestHi;
    tag <== operation.out;
}

component main { public [wallet, digestLo, digestHi] } = PinVerification();
