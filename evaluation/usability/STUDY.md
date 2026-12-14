# Study records and workflow definitions

No verified participant results are included here. For a completed study, preserve the actual procedure, version, eligibility rules, deviations, clocks and missing data. The design below is a reference for replication. It is not evidence of pre-registration, ethics review or consent. Resolve the institutional decision, committee name, reference, dates, permitted uses and retention schedule before collecting data. Maintain an access-controlled record of recruitment, exclusions, consent, withdrawal and any compensation. Never commit this record or use a participant's normal wallet or mail.

## Freeze the design

1. Freeze a build and the network, browser, wallet connector, devices, privacy notice, operator script and time limits. Pilot separately. Lock primary outcomes and sample sizes before recruitment. Predefine the boundaries of assistance and non-starts.
2. Recruit across the intended user population. Report recruitment channel, age bands, experience with wallets and any consented subgroup characteristics where disclosure risk permits. Avoid identifying small groups. Track who withdrew without retaining withdrawn measurements contrary to consent.
3. Use a separate development cohort for threshold selection. Record camera and capture conditions, illumination, pose, assistive needs, session spacing, presentation type and the reason for every rejected capture. Measure check-in and teardown separately. Explain that the prover receives the signed test message and blind. Use study accounts and test tokens only.
4. Copy the three empty CSV headers here into the ignored `evaluation/private/` directory. Use pseudonyms generated for the study, never email addresses, raw templates, PINs or on-chain addresses. Keep the linkage key elsewhere. Review the raw files before publishing any de-identified aggregates.

## Participant session

Ask each participant to enroll, make one specified purchase and reset a forgotten PIN on the original browser, in that order. Link the test mailbox as a separate setup step before timing the reset. If an existing study included binding in reset time, label it separately. Record first attempts before offering help. Each task starts at its prompt and ends at the displayed, chain-checked outcome, failure, help request or time limit. Define the limit before use. Stop on a safety concern or withdrawal. Do not infer pass from a receipt alone.

- In [workflows.csv](workflows.csv), use each of `enrollment`, `payment`, `pin_reset` once per included participant. Use `success`, `assisted`, `timeout`, `failed` or `not_started`. Log elapsed milliseconds, zero for a non-start, and a coded reason for each non-success. A failed prerequisite may create non-starts. These count in the assigned denominator. Keep repeat technical trials in a separate dataset.
- Use [responses.csv](responses.csv) and the [questionnaire](SUS.md) after all attempts. Record missing questionnaires and explain exclusions. Score items without rounding and check the frequency of repeated patterns against original records. A mean is not an individual response.
- For reset, distinguish first-attempt task completion from contract behavior. Separately log the challenge, mail delivery, DNS, proving, inclusion, wallet confirmation and new credential check as durations without message contents. Exercise correct approval, changed fields, copied evidence, binding change, DNS expiry, pause, repeat, provider failure and mailbox-only control in isolated test accounts. Report transactions and independent sessions separately.

## Corrections and repeat attempts

Keep originals and the linkage key under the institution’s access controls. Record the changed field, original and revised values and reason in a private correction log. Document original, excluded and final counts. A corrected transcription and a later successful retry have different meanings. Keep each first outcome and elapsed time intact when help is provided or a retry occurs. Do not count a retry as another person. Distinct SUS item patterns and the score distribution are diagnostics. Identical scores alone do not imply duplicate participants. Investigate missing data before running the complete-record tools. Never invent missing fields or drop a participant merely to pass validation.

## Biometric trials

Use the production capture rule for one claimed identity, one target template and a separate probe session. For every presentation record `development` or `held_out`, a unique trial ID, target, source, session, device class and lighting in [biometric.csv](biometric.csv). The source is the presented identity. Use `genuine`, `impostor`, `print`, `screen` or `replay`. Record `accept`, `reject` or `no_capture`. Label a policy rejection as a rejection even if caused by the liveness check. Reserve no_capture for missing or unusable capture. Retain separate diagnostic reason codes privately. Balance and randomize conditions within the held-out sample.

Report genuine rejections and impostor accepts over completed decisions, acquisition failures over attempts, and acceptance by presentation type over both denominators. The code checks split overlap by source and target. Repeated probes of one person are correlated. Use an identity-clustered analysis accounting for reused source and target identities before making population inferences. No automated capture outcome establishes payment authorization.

## Independent network records

Use the [network header](network.csv) for test accounts only. Never join run IDs, hashes or wallet addresses to study IDs. Put private logs in the ignored directory. Record the chain ID in decimal and operation as `register`, `delegate`, `bind_email`, `pay`, `reset` or `revoke`. Count each transaction once. Use `success`, `reverted`, `failed_before_submission`, `pending` or `simulation`. Include all attempts. Leave unavailable fields empty. Include a public test hash only if permitted. Supply the build, deployment, clock definitions, network conditions, finality policy, real or mocked provider path and failed stages separately.

The analysis checks syntax and separates operations and outcomes. It reports successful intervals only where the timestamps exist. Submission plus receipt uses both intervals from the same row. Analyse different builds, timing policies and cohorts in separate files. This offline check cannot verify a receipt. Independently validate the chain, deployed code, call, receipt status, emitted effects and confirmation depth before describing a live result. Record the real mail and proof path separately from an on-chain reset.

## Analysis

```sh
python3 evaluation/study.py workflows evaluation/private/workflows.csv
python3 evaluation/study.py biometric evaluation/private/biometric.csv
python3 evaluation/study.py network evaluation/private/network.csv
python3 evaluation/analyze.py sus evaluation/private/responses.csv
```

Workflow intervals assume an independent first attempt by each participant within a task. Use design-specific power or precision calculations. As an illustration, for zero failures in independent Bernoulli trials, the lower two-sided 95% exact bound equals 0.025 raised to the power 1/n. To exceed 0.99 requires 368 successes. This calculation does not prescribe a participant count or justify extrapolation across devices. A smaller pilot may instead report descriptive results and wide intervals. Set separate risk-based goals for false approvals and task completion before data collection.
