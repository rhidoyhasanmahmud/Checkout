# Measurement protocol

Run from the project root after installation, circuit generation and tests.

```sh
make benchmark
python3 evaluation/analyze.py performance evaluation/performance/anvil.json
```

The first command creates a new isolated Anvil process and writes the completed run to `evaluation/private/local.json`. The second command independently summarizes the checked-in [reference run](anvil.json). Both use [the same analysis](../analyze.py). A failed assertion or timeout aborts a run. Check the exit status and timestamp before reading any existing output. A benchmark attempt during development timed out waiting for a block notification. That attempt was discarded. The reference protocol directly queries the transaction receipt, waits 10 ms between missing receipts and fails after 30 s. No partial rows are pooled.

## Reference run

The figures below come from the checked-in JSON. The shared host was also running other build and verification tasks. These timings describe that run and cannot characterize public network latency.

| Measurement | n | Median ms | p95 ms | Median gas |
| --- | ---: | ---: | ---: | ---: |
| Local proof | 100 | 344.98 | 615.66 | — |
| Separate off-chain verification | 100 | 10.12 | 27.00 | — |
| Payment preparation through receipt | 100 | 367.48 | 660.78 | 279,027 |
| Registration transaction | 100 | 16.94 | 27.25 | 291,914 |
| Designation and check | 100 | 15.40 | 18.29 | 36,885 |
| Mailbox binding | 100 | 13.84 | 16.05 | 67,633 |
| Reset with mock evidence | 100 | 14.07 | 16.64 | 271,245 |
| Repeated reset, reverted | 100 | 13.68 | 17.66 | 34,370 |

## What was measured

* The reference run uses Node, the single-threaded snarkjs prover, an in-memory WASM and key, a loopback RPC, Anvil Prague with automining, demo tokens and disposable keys. See the JSON environment block for CPU, OS, software, network, start time and artifact hashes. The shared host does not guarantee isolated CPU or network scheduling.
* `samples` contains 100 consecutive payments by one registered wallet after five warm-ups. Each gets a new nonce and proof. The first stage reads state and prepares inputs. The second computes the proof. Submission includes conversion to Solidity, local signing and RPC submission. Receipt time ends at the first observed successful receipt. The total uses the same start and stop points. The independent verification timer starts afterward. Its duration is excluded from the total.
* `lifecycle` contains 100 fresh test wallets after five warm-ups. Each transaction measurement includes signing, submission and receipt. Delegation also includes authorization and the post-transaction designation check. Registration and reset proof generation, funding and test fixture setup are outside these times. Binding uses the actual email-binding contract. Reset uses a **mock approval**. The reverted case resubmits the completed reset. No real DNS, mail delivery, DKIM proving, or email proof verification is timed.
* The top-level `gas` values are individual smoke observations. Use the per-row distributions for comparisons. Gas is in EVM gas units. The sponsor limits a payment to 400,000 gas as a demo budget. This does not estimate rollup data fees or validate a production cost target.
* The analysis uses the ordinary median, arithmetic mean, sample standard deviation and nearest-rank p95 only when n ≥ 100. It verifies every payment decomposition before aggregation. The observations share a host and execution order. Interpret the percentiles descriptively.

## External replication

Record the commit, artifact hashes, block, `arbOSVersion`, contract bytecode, RPC region, wallet and browser versions, hardware, load, warm-up policy, failed submissions and confirmation depth. Run `node script/network.mjs` to capture network metadata. Provision new demo accounts and an explicit transaction budget separately. Use one monotonic clock for browser capture, local match, proof generation, relay round trip and displayed receipt. Log the first included block and the chosen finality criterion separately. Use the same timing boundaries for baselines. Separate a participant's time to compose and send email from DNS, proof and on-chain times. The local experiment supplies no browser-camera or public testnet latency estimates.
