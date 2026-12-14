# Measurement protocol

Run from the project root after installation, circuit generation and tests.

```sh
make benchmark
python3 evaluation/analyze.py performance evaluation/performance/anvil.json
```

The first command creates a new isolated Anvil process and writes the completed run to `evaluation/private/local.json`. The second command independently summarizes the checked-in [reference run](anvil.json). Both use [the same analysis](../analyze.py). A failed assertion or timeout aborts a run. Check the exit status and timestamp before reading any existing output. A benchmark attempt during development timed out waiting for a block notification. That attempt was discarded. The reference protocol directly queries the transaction receipt, waits 10 ms between missing receipts and fails after 30 s. No partial rows are pooled.

## Reference run

[The generated measurement table](RESULTS.md) is the single summary for [Anvil](anvil.json) and [Chromium](browser.json). The host also ran build tasks. Do not pool this new run with the previous commit's measurements. These times are descriptive. Run `python3 evaluation/report.py --check` to verify the checked-in table. Use `python3 evaluation/report.py --anvil evaluation/private/local.json` to summarize a replication with the checked-in browser data.

## Matched transaction intervals

Run `make benchmark-paired` to write a fresh `evaluation/private/paired.json`. The [reference pairs](paired.json) use five warm-ups and 100 further disposable wallets on a separate local node. Each wallet receives seven units of the demo token, registers a commitment, designates the implementation and makes one sponsored transfer of all seven units. Both timers use the same send helper from before signing to the first successful receipt. Provisioning, proof generation, conversion, designation and the nonce and balance assertions are outside both timers. The script aborts on any failed check. No external account or RPC is needed.

The within-wallet difference is calculated before taking its median. Registration is always first and owner-submitted. Payment is sponsor-submitted and drains this test balance. Sender, token storage transitions and order therefore differ from each other and from repeated payments in the original series. Do not pool these rows, subtract marginal medians or infer end-to-end speed. The one-million-unit transaction limit used by the local helper differs from the lower gas regression budgets checked after execution.

## Browser comparison

With Python 3.12, Playwright 1.62.0 and cryptography 50.0.0, install the Playwright Chromium distribution or set CHROMIUM_PATH to a trusted headless shell. The reference used Chromium headless shell 141.0.7390.54. Run `python3 evaluation/performance/browser.py` from the project root after the web assets are built. The script intercepts requests, uses only local assets and saves a complete run to `evaluation/private/browser.json`. Rerun the report with `--browser evaluation/private/browser.json`.

Each of five warm-up and 100 measured pairs uses a fresh challenge shared by both components. The order alternates. The browser measures snarkjs fullProve, proof verification and a virtual CTAP2 WebAuthn assertion separately. Only assertion acquisition is timed. The harness checks challenge, origin, user presence and verification flags, RP ID hash, counter and ES256 signature. It excludes registration, verification time for the assertion, human interaction, the camera and network settlement. Comparing isolated components cannot determine which end-to-end workflow is faster.

## Gas regression limits

The earlier [calibration run](https://github.com/rhidoyhasanmahmud/Checkout/blob/bce399538747fc64ee67cb4514652394628ff0bc/evaluation/performance/anvil.json) provided the largest local gas value for each transaction. A 25% engineering allowance rounded upward to the next 10,000 gas gives the lifecycle ceilings. Retain the sponsor’s larger 400,000 payment cap. The allowance is a local regression rule, chosen after calibration. It is neither an economic threshold nor a network fee quote. [The report script](../report.py) checks every row, including the reverted reset.

## What was measured

* The reference run uses Node, the single-threaded snarkjs prover, an in-memory WASM and key, a loopback RPC, Anvil Prague with automining, demo tokens and disposable keys. See the JSON environment block for CPU, OS, software, network, start time and artifact hashes. The shared host does not guarantee isolated CPU or network scheduling.
* `samples` contains 100 consecutive payments by one registered wallet after five warm-ups. Each gets a new nonce and proof. The first stage reads state and prepares inputs. The second computes the proof. Submission includes conversion to Solidity, local signing and RPC submission. Receipt time ends at the first observed successful receipt. The total uses the same start and stop points. The independent verification timer starts afterward. Its duration is excluded from the total.
* `lifecycle` contains 100 fresh test wallets after five warm-ups. Each transaction measurement includes signing, submission and receipt. Delegation also includes authorization and the post-transaction designation check. Registration and reset proof generation, funding and test fixture setup are outside these times. Binding uses the actual email-binding contract. Reset uses a **mock approval**. The reverted case resubmits the completed reset. No real DNS, mail delivery, DKIM proving, or email proof verification is timed.
* The top-level `gas` values are individual smoke observations. Use the per-row distributions for comparisons. Gas is in EVM gas units. The sponsor limits a payment to 400,000 gas as a demo budget. This does not estimate rollup data fees or validate a production cost target.
* The analysis uses the ordinary median, arithmetic mean, sample standard deviation and nearest-rank p95 only when n ≥ 100. It verifies every payment decomposition before aggregation. The observations share a host and execution order. Interpret the percentiles descriptively.

## External replication

Record the commit, artifact hashes, block, `arbOSVersion`, contract bytecode, RPC region, wallet and browser versions, hardware, load, warm-up policy, failed submissions and confirmation depth. Run `node script/network.mjs` to capture network metadata. Provision new demo accounts and an explicit transaction budget separately. Use one monotonic clock for browser capture, local match, proof generation, relay round trip and displayed receipt. Log the first included block and the chosen finality criterion separately. Use the same timing boundaries for baselines. Separate a participant's time to compose and send email from DNS, proof and on-chain times. The local experiment supplies no browser-camera or public testnet latency estimates.

See the separate [testnet simulation](NETWORK.md) for a pinned network observation.
