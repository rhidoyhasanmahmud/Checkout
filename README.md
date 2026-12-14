# Checkout

Research prototype for a delegated token payment with local face matching, a PIN proof and an email-assisted PIN reset. Use disposable accounts and demo tokens only. This revision tightens the email prover policy. Deploy the new prover and its dependent contracts together. This branch changes the circuit, verifier, contract ABIs, data storage and recovery protocol. It requires **new deployments and enrollment**. Do not reuse old addresses, approvals or credentials.

| Goal | Start here |
| --- | --- |
| Understand the protocol and its limits | [Protocol and threat model](PROTOCOL.md) |
| Check implementation and evidence gaps | [Validation checklist](evaluation/VALIDATION.md) |
| Reproduce the measurement table | [Component results and local gas limits](evaluation/performance/RESULTS.md) |
| Verify chain support without a funded account | [Pinned Arbitrum Sepolia simulation](evaluation/performance/NETWORK.md) |
| Prepare a future user study | [Study protocol and empty input files](evaluation/usability/STUDY.md) |
| Run local measurements | [Performance and gas](evaluation/performance/README.md) |
| Inspect verification, static findings and face matching | [Security checks](evaluation/security/README.md) |
| Score a consented questionnaire | [SUS instructions](evaluation/usability/SUS.md) |

## Reproduce the local experiments

Use Linux x86-64 with Git, curl, Bash, GNU Make, Node 24, npm and Python 3.11 or newer. Use a fresh clone. The first build needs internet access for the pinned dependencies and Solidity 0.8.28. Set `FOUNDRY_SOLC` to the absolute path of a local 0.8.28 compiler if needed.

```sh
make install
make zk-build
make test
npm --prefix frontend run build
make benchmark
```

The root npm lock includes Forge, Cast, Anvil, Circom and snarkjs. The dependency script downloads missing archives from the existing Soldeer lock and checks their SHA-256 values. The circuit build verifies the reference research key, regenerates the verifier and browser assets and checks six file hashes. The web build uses the compiled contract ABIs and same-origin Human.js models. Without a Dynamic environment ID it serves a configuration notice. The local tests need no wallet secrets, external RPC, face data or email service.

`make test` includes the registry and delegation tests, real-verifier boundary checks, email contract tests, circuit and analysis checks, a real local EIP-7702 and Groth16 smoke test, and frontend type checking. The Anvil email approval is a test double. See the [raw local measurements](evaluation/performance/anvil.json) for the exact scope. The table consistency check runs in the Python suite. Run `make relay-test` for a production build and the isolated HTTP test. Additional DKIM and browser checks have separate Python dependencies documented in the evaluation guides. Optional synthetic matching checks run with `npm --prefix frontend run test:biometric`.

## Configure the browser demo

The browser demo targets Arbitrum Sepolia, chain 421614. Run the steps above first. A separate deployment requires an authorized, funded test account and an available vlayer router. No deployment is performed by the build or tests.

1. Review `script/DeployAll.s.sol` and configure `ARBITRUM_SEPOLIA_RPC_URL` for the shell. If deploying, use `make deploy-all ACCOUNT=<test-keystore-name>` with an encrypted Foundry keystore. Use `make update-envs` only after confirming the resulting addresses. Inspect the deployed verifier and token before enrolling.
2. Configure the following values in the ignored `frontend/.env.local`. All `NEXT_PUBLIC_*` values are visible to the browser. Keep the sponsor isolated, limit gas expenditure at the gateway, and restrict the relay to the test group. Never enter a payer key into this web app.
3. Run `npm --prefix frontend run dev` and connect an Ethereum wallet on the test chain. Use the same browser profile for registration, payment and PIN reset. The mock token supports test minting. Do not approve unlimited allowances.
4. Confirm the displayed implementation independently before enabling EIP-7702. Use **Enable or check** with a connector exposing native authorization signing. For JSON-RPC wallets without this capability, use the local encrypted test keystore for that same address and run `bash script/designate.sh <test-keystore-name> enable`. Export the RPC, registry and delegation variables to the shell first. Check the designation in the dashboard.
5. Pause to cancel outstanding proofs. To clear delegation, choose **Revoke** or use `bash script/designate.sh <test-keystore-name> revoke`. Verify the account code afterward. Deleting local data does not cancel proofs or clear delegation.

| Variable | Purpose |
| --- | --- |
| NEXT_PUBLIC_DYNAMIC_ENVIRONMENT_ID | Wallet connector configuration |
| NEXT_PUBLIC_RPC_URL | Browser-safe testnet RPC, optional if the chain default is reachable |
| NEXT_PUBLIC_REGISTRY_ADDRESS, NEXT_PUBLIC_DELEGATION_ADDRESS | New Registry and the implementation created by it |
| NEXT_PUBLIC_PAYMENT_TOKEN_ADDRESS, NEXT_PUBLIC_MERCHANT_ADDRESS | Six-decimal demo token and intended recipient |
| NEXT_PUBLIC_EMAIL_VERIFIER_ADDRESS | Email verifier referenced by the Registry |
| NEXT_PUBLIC_VLAYER_PROVER_URL, NEXT_PUBLIC_VLAYER_DNS_URL | Trusted, browser-accessible prover and DNS resolver for email reset. Require actual Groth16 support and appropriate access controls. |
| ARBITRUM_SEPOLIA_RPC_URL, RELAYER_PRIVATE_KEY | Server-only RPC and a limited-balance sponsor for payment gas |

Use `node script/network.mjs [block-number]` with the shell configuration to capture the block hash, ArbOS version and deployment for an authorized run. Optionally export `TEST_WALLET` to check the account designation. Inspect actual type-4 receipts and code before claiming network support at any historical block.

## Migration and data handling

The PIN service, Supabase enrollment and search routes, server-side wallet signing and administrator reset flags have been retired. The SQL files describe the historical deployment. Changing this code does not erase a hosted database, revoke existing delegations, remove token allowances or rotate keys. Review these separately with the operator. The former Vite example under `email_recovery/vlayer` is historical and incompatible with this protocol. Use the integrated reset page. Never commit live secrets, email messages, real face templates or participant data.
