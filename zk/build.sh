#!/usr/bin/env bash
# Reproduce the published research key by default. A new setup requires redeployment.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/node_modules/.bin:$PATH"
out=zk/build
mkdir -p "$out" frontend/public/zk
ptau=zk/outputs/pot12.ptau
echo "dcf4ea473bf14b971ce5f7b7c1d6ce1c41a8ed042cdb75b65ca9178e3a3c7c17  $ptau" | sha256sum -c -
circom2 zk/circuits/pinVerification.circom --wasm --sym --r1cs --O2 -o "$out"
base=$out/pinVerification
if [[ "${1:-}" == "--new-key" ]]; then
    snarkjs groth16 setup "$base.r1cs" "$ptau" "$out/initial.zkey"
    # Feed OS randomness through stdin. Never deploy the un-contributed setup.
    node -e "console.log(require('node:crypto').randomBytes(64).toString('hex'))" |
        snarkjs zkey contribute "$out/initial.zkey" "$base.zkey" --name=local-research
else
    cp zk/reference/pinVerification.zkey "$base.zkey"
fi
snarkjs zkey verify "$base.r1cs" "$ptau" "$base.zkey"
snarkjs zkey export verificationkey "$base.zkey" "$out/verification_key.json"
snarkjs zkey export solidityverifier "$base.zkey" src/verifier.sol
cp "$out/pinVerification_js/pinVerification.wasm" "$base.zkey" node_modules/snarkjs/build/snarkjs.min.js frontend/public/zk/
sha256sum "$base.r1cs" "$out/verification_key.json" frontend/public/zk/* src/verifier.sol > "$out/SHA256SUMS"
if [[ "${1:-}" != "--new-key" ]]; then
    sha256sum -c zk/reference/SHA256SUMS
fi
