# Component measurements

Generated with `python3 evaluation/report.py` from [Anvil](anvil.json) and [Chromium](browser.json). See [measurement boundaries](README.md) before comparing rows.

| Stage | n | Median ms | Mean ms | Sample SD ms | p95 ms | Median gas | Local gas ceiling |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Registration | 100 | 16.62 | 17.69 | 5.66 | 23.22 | 291,914 | 370,000 |
| Designation | 100 | 14.46 | 14.73 | 1.22 | 16.17 | 36,885 | 50,000 |
| Bind email | 100 | 13.11 | 13.08 | 2.39 | 15.39 | 67,633 | 90,000 |
| Reset with mock approval | 100 | 13.29 | 13.58 | 1.56 | 14.72 | 271,245 | 340,000 |
| Repeated reset (reverted) | 100 | 12.99 | 13.26 | 2.04 | 14.38 | 34,370 | 50,000 |
| Node proof | 100 | 304.73 | 315.97 | 37.09 | 374.65 | — | — |
| Separate Node verification | 100 | 9.78 | 11.77 | 8.03 | 20.18 | — | — |
| Local payment through receipt | 100 | 322.91 | 335.13 | 38.37 | 391.83 | 279,027 | 400,000 |
| Browser proof | 100 | 164.60 | 175.64 | 36.39 | 261.50 | — | — |
| Browser verification | 100 | 9.10 | 10.36 | 4.47 | 18.60 | — | — |
| Virtual WebAuthn assertion | 100 | 0.80 | 0.96 | 1.09 | 1.70 | — | — |

The virtual authenticator automates user presence and verification. It measures only assertion acquisition. It excludes human interaction and settlement. The payment total uses each run's timestamps. Separate verification is excluded.

## Transactions on the same wallet

A [separate run](paired.json) times signing through first receipt after proof conversion for both calls. Each wallet registers first and then makes one sponsored payment. Five warm-up pairs are excluded.

| Stage | n | Median ms | Mean ms | Sample SD ms | p95 ms | Median gas | Local gas ceiling |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Owner register | 100 | 15.77 | 15.94 | 1.48 | 17.50 | 291,914 | 370,000 |
| Sponsored agree | 100 | 16.26 | 16.81 | 3.66 | 19.32 | 274,203 | 400,000 |

Median of within-wallet differences (agree minus register) is +0.47 ms. Order, sender and state differ. This descriptive contrast excludes proving, provisioning, the camera and the user.
