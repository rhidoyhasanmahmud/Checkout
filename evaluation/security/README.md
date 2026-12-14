# Security checks

Run `make test` at the root after setup. The Foundry state tests use deterministic doubles. The verifier-return tests use the generated verifier. The Anvil smoke test uses a real Groth16 proof, real type-4 transactions and a mock mailbox approval. No participant or testnet credentials are needed.

## Static analysis

The reports under `audit/` are historical. They must not be cited as scans of the new implementation. To repeat the inspection, install Slither 0.11.6, put the root `node_modules/.bin` directory on PATH and run each command separately. A nonzero findings exit code is expected.

```sh
slither . --config-file ./slither.config.json
(cd email_recovery && slither . --config-file ./slither.config.json)
```

The local scan counted 11 findings in the root project and zero in the separate email project (99 detectors each). Assembly was enabled. The v1 configuration excluded a transfer detector and filtered the application’s vlayer folder. Both exclusions have been removed. The Aderyn rerun is documented below.

| Finding | Count | Interpretation and evidence |
| --- | ---: | --- |
| incorrect-return | 3 | Generated Groth16 Yul helpers return from the verifier call frame. See the checks below. |
| locked-ether | 1 | A delegated EOA retains the ability to sign ordinary transfers. The standalone implementation rejects ordinary deposits. The delegated EOA accepts them. The direct-deposit test covers both contexts. |
| reentrancy-events | 1 | The Registry consumes the nonce before the transfer. A failed transfer reverts the entire call. The test design trusts the fixed demo token, and the event is emitted after a successful transfer. Do not generalize this to callback tokens. |
| timestamp | 1 | Deadlines use chain time. Block production and ordering affect boundary transactions. Tests reject the exact expiry and deadlines beyond the window. |
| assembly | 4 | Generated verifier and helper assembly require separate review and exact artifact matching. |
| missing-inheritance | 1 | The generated contract implements the expected ABI structurally. Rebuild and run the proof integration test after regeneration. |

## Yul return review

In `src/verifier.sol`, `verifyProof` is an **external call from Registry**. Inside the generated assembly, `checkField` and both unsuccessful elliptic-curve precompile paths in `g1_mulAccC` store zero at memory offset 0 and return 32 bytes. The normal path writes the pairing result and returns one ABI word. There is no authorization or storage update in the verifier after this block. An early return cannot exit the calling Registry. Its `_verify` rejects false before advancing the nonce. A verifier revert propagates.

`test/VerifierReturn.t.sol` checks the precise false word at the BN254 scalar modulus for each public signal, invalid pairing and unchanged Registry state. `evaluation/performance/local.mjs` checks a valid proof, a modified proof and individual signal mutations. No forced precompile outage was tested. This is a scoped explanation for the generated code. It does not dismiss future generator changes or certify the other findings.

## Identification and access

The local integration check deliberately succeeds without camera input when the payment proof is valid. Incorrect PIN and incorrect device secret fail separately. The camera is a browser-level one-to-one match against the connected account. There is no signed biometric assertion and no on-chain liveness check. The application thresholds (detector 0.6, liveness 0.8, anti-spoof 0.8, cosine 0.85) are provisional. Missing scores fail closed. Neither the thresholds nor camera performance have been validated for payments.

`npm --prefix frontend run test:biometric` creates deterministic random vectors with seed 1337. It exercises arithmetic only. Per-person sample reuse makes independent binomial intervals inappropriate here. For an approved dataset, use `node frontend/scripts/biometric-eval.js /private/path consented` with JSON arrays of vectors in `genuine`, `impostors` and `spoof`. A spoof filename must match its enrolled target. The first half of each genuine file builds the template. The second half supplies probes. Each impostor file gets one predetermined claimed identity in sorted round-robin order. This harness does not test the camera or the presentation attack detectors.

For an actual evaluation select thresholds on separate development subjects. Lock them before acquiring held-out sessions. Record device, lighting, pose, enrollment and probe dates, presentation type, failure to acquire, identity-level clustering and consented demographic summaries. Report presentation failures separately from lookup errors and unauthorized payments. Keep templates and raw images outside Git.

## Additional checks

After `make test`, build with `npm --prefix frontend run build` and run `node evaluation/security/relay.mjs`. It launches Next and Anvil on loopback only. An encrypted throwaway wallet enables the designation. The actual HTTP route rejects a modified amount, accepts a valid payment without camera input and rejects a replay. The mock token balance must change only once. The test pauses and revokes at exit. A successful test confirms the limits of the face check.

The client expires a match after 60 seconds or on a profile change. Five incorrect PIN results trigger a 30-second cooldown in the tab. These are interface choices. They do not constrain an independent caller, another tab or offline computation. The test suite checks the boundaries. A uniform six-digit PIN gives at most log2(1,000,000) = 19.93 bits. Under independent, uniform generation the additional nonzero secret has 2^128 − 1 possible values. A public commitment admits a check of a candidate pair. A PIN alone does not specify that pair. If the secret leaks, the domain contracts to one million PIN values at most, and user choices may be skewed. No empirical guess-rate or end-to-end security-bit claim follows from this count.

Run `python3 evaluation/security/mail_signature.py` with dkimpy 1.1.8 and cryptography 50.0.0. The test signs synthetic mail with an ephemeral RSA-2048 key and resolves its public key in memory. It checks six signature outcomes, including a changed unsigned Subject and content outside a signed length that can still pass DKIM. The independent Solidity tests reject these policies before an approval is made. The tests use separate fixtures. Neither test calls a remote prover or generates a live vlayer seal.

## Static finding review

[Aderyn 0.6.8](https://github.com/Cyfrin/aderyn/tree/aderyn-v0.6.8) ran 88 detectors on each source tree. The [root report](aderyn-root.json) has three high categories (six locations) and seven low categories. The [email report](aderyn-email.json) has zero high and five low categories. Counts describe detectors and sites. They do not establish exploitability. These are scoped scans of application source, excluding dependency internals.

| High category | Code and test evidence | Residual assumption |
| --- | --- | --- |
| Contract locks Ether | Delegation.receive rejects a direct ordinary deposit to the implementation, tested in DelegationProof. When executed on the EOA, the account retains ordinary key-signed transfers. | Forced Ether at the standalone implementation may remain inaccessible. Do not fund it. |
| State after an external call | Registry.recover uses view interfaces for approval, binding, nonce and proof reads. Solidity emits static calls. ReadOnlyApprovalTest substitutes a dependency attempting a write. Recovery reverts with unchanged credential and nonce. | A dishonest dependency could still return a false statement. Its identity and code are trusted. |
| Four Yul return locations | See the verifier discussion above. Three early exits encode false. The fourth returns the pairing result to Registry. | A regenerated verifier requires a fresh review of return values and caller behavior. |

For reproduction we built the upstream 0.6.8 source archive (SHA-256 `2d4afdb52bae30f8488e5d9470a281d284c0b286455b61b474e6c2e7dafe343a`) with the locked Cargo dependencies and Rust 1.100.1. The only build adaptation removed the first-line `#![feature(result_option_map_or_default)]` in aderyn_driver/src/lib.rs because it is stable in this compiler. Run `aderyn . -o report.json` in each project after installing the Solidity dependencies. Preserve original reports with the version under review. The findings remain subject to independent review.
