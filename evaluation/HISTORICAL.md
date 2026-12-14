# Historical measurement boundaries

These notes describe the archived implementation at [44dd90a](https://github.com/rhidoyhasanmahmud/Checkout/tree/44dd90a3ac14e58a7eba2095551b5915e9e5759b). The present version compares a single claimed wallet with a local template. Historical gallery results cannot estimate its performance.

## Generated vectors

A replay used the archived [package commands](https://github.com/rhidoyhasanmahmud/Checkout/blob/44dd90a3ac14e58a7eba2095551b5915e9e5759b/frontend/package.json#L10-L11) in an isolated directory. The [generator](https://github.com/rhidoyhasanmahmud/Checkout/blob/44dd90a3ac14e58a7eba2095551b5915e9e5759b/frontend/scripts/generate-embeddings.js) perturbed a base vector with default seed 1337. The base vector's provenance is unverified. The replay retained aggregate counts only. The [evaluator](https://github.com/rhidoyhasanmahmud/Checkout/blob/44dd90a3ac14e58a7eba2095551b5915e9e5759b/frontend/scripts/biometric-eval.js#L129-L197) used a threshold of 0.85 and a holdout fraction of 0.5. A second run exposed its existing counters in the return value. All four original outputs matched the first run.

| Generated condition | Recorded event | Count | Rate |
| --- | --- | ---: | ---: |
| 200 impostor profiles × 30 probes | Any gallery match | 190 / 6,000 | 3.17% |
| 20 profiles × 36 spoof vectors | Claimed reference accepted | 23 / 720 | 3.19% |
| 20 profiles × 30 held-out genuine probes | Claimed reference rejected | 18 / 600 | 3.00% |
| Same genuine probes | Ambiguous gallery decision | 97 / 600 | 16.17% |

Each generated profile had 60 genuine vectors, split equally between enrolment and probes. The ambiguity counter runs only in the genuine loop. It checks whether the best similarity is within 0.02 of the threshold or the two largest similarities differ by at most 0.02. This event can overlap with rejection. A replay can explain the arithmetic without authenticating an original dataset. Synthetic vectors cannot test camera presentation attacks or participant performance.

## Timers

The earlier [workflow script](https://github.com/rhidoyhasanmahmud/Checkout/blob/44dd90a3ac14e58a7eba2095551b5915e9e5759b/frontend/scripts/perf/e2e-latency-bench.js) models capture with a delay and calls registration. Its total includes state and nonce reads outside the individual stage timers. Its receipt interval starts after the transaction hash. The [verification benchmark](https://github.com/rhidoyhasanmahmud/Checkout/blob/44dd90a3ac14e58a7eba2095551b5915e9e5759b/frontend/scripts/perf/onchain-verify-bench.js) starts before submission. Medians from unlike clocks cannot be interchanged or summed to recover a median total.

The [paired measurement](performance/README.md#matched-transaction-intervals) instead uses the same send and receipt helper for both transactions. A local reset with mock approval measures only a transaction. Any comparison with a user task requires the original start and stop events, inclusion rules, assistance and failure records. Two quantiles below another series' minimum cannot come from a subset of those same times.
