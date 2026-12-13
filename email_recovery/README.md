# PIN reset evidence

Use the [root setup](../README.md). The active integration uses the Solidity files under `src/vlayer` and the [Next.js reset flow](../frontend/app/reset-pin/page.tsx). A real provider must return Groth16 evidence. The demo router's fake seal mode is rejected, including for tests of the public verifier. No custom verifier is installed at deployment.

The [protocol](../PROTOCOL.md) describes the challenge, sender binding, session invalidation and trust assumptions. The Vite scaffold is a historical example with incompatible calls. Do not use its environment files, keys, fixtures or deployment scripts for a study.

The unit tests check deterministic message parsing, binding version and fake seal rejection. They do not exercise a live email provider, DNS resolver or proving service.
