# Security checks

Run `make test` at the root after setup. The Foundry state tests use deterministic doubles. The verifier-return tests use the generated verifier. The Anvil smoke test uses a real Groth16 proof, real type-4 transactions and a mock mailbox approval. No participant or testnet credentials are needed.

## Static analysis

The reports under `audit/` are historical. They must not be cited as scans of the new implementation. To repeat the inspection, install Slither 0.11.6, put the root `node_modules/.bin` directory on PATH and run each command separately. A nonzero findings exit code is expected.

```sh
slither . --config-file ./slither.config.json
(cd email_recovery && slither . --config-file ./slither.config.json)
```

The local scan counted 11 findings in the root project and zero in the separate email project (99 detectors each). Assembly was enabled. The v1 configuration excluded a transfer detector and filtered the application’s vlayer folder. Both exclusions have been removed. Aderyn was not rerun.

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
