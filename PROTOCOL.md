# Protocol and threat model

## Scope and assets

The owner keeps an externally owned account (EOA). A relayer may submit one precisely specified ERC-20 transfer using a valid proof. Assets at risk include tokens, owner signing authority, device secret, mailbox binding, face template and transaction metadata. The trust boundary includes the wallet, browser origin and installed code, trusted setup, immutable Registry and verifier, chosen token, chain consensus and the email proof providers. The application exposes token amounts and addresses on-chain.

## Delegation and state

[EIP-7702](https://eips.ethereum.org/EIPS/eip-7702) uses a type-4 transaction with authorization tuples `[chain_id, address, nonce, y_parity, r, s]`. The signed message is `keccak256(0x05 || rlp([chain_id, address, nonce]))`. The tuple designates code. Payment details are checked separately. The application uses a specific chain ID and checks the resulting `0xef0100 || implementation` account code. A designation persists across calls, including a failed execution. A new authorization can replace it or clear it with the zero address. The protocol nonce below is distinct from the EOA transaction nonce. A direct revocation does not increment the Registry nonce. Pause before clearing so that reinstallation cannot revive outstanding unexpired proofs.

| Transition | Caller and conditions | Effect on success |
| --- | --- | --- |
| Register | Wallet calls Registry, empty commitment, valid register proof, deadline within 15 minutes | Store nonzero commitment and advance nonce |
| Set email | Wallet calls email verifier with a nonzero blinded hash | Replace binding and advance binding version |
| Pay | Relayer calls the **EOA**. Its code calls Registry as that EOA. Check exact designation, unpaused state, current commitment, nonce, deadline within five minutes, fixed token, nonzero amount and distinct nonzero recipient. Verify the payment proof. | Advance nonce, transfer from EOA and emit Paid. A failed transfer rolls everything back. |
| Pause or resume | Enrolled wallet calls Registry | Set flag and advance nonce, including repeated calls |
| Reset | Enrolled wallet calls Registry with a different nonzero commitment, valid reset proof and current email approval within 15 minutes | Replace credential and advance nonce atomically. Pause state is preserved. |

There is no arbitrary-call interface, caller-selected source address, public nonce mutator for another wallet or withdrawal function. A plain transfer to an undelegated EOA may have a successful receipt without executing any payment logic. The relay and client check the Paid event. The implementation address and Registry are immutable code constants so execution does not depend on initialized EOA storage. A compromised owner key can replace the designation or transfer assets directly.

## Proof relation

The [circuit](zk/circuits/pinVerification.circom) uses Circom 2.2.2 with O2, circomlib Poseidon, Groth16 over BN254 and snarkjs 0.7.6. This build has **727 constraints, 730 wires, two private inputs, three public inputs and two public outputs**. The compile log and the R1CS hash are the source of record for each build.

* Private inputs are a six-character decimal PIN represented as an integer in 0–999999 and a nonzero uniform 128-bit device secret. The browser preserves leading zeros when entering the PIN. Rejection of overlong or short strings is a UI rule. The circuit checks the numeric range.
* Let W be the wallet as a 160-bit integer. C = Poseidon(W, PIN, secret). Compute D from the typed ABI encoding below, L = D mod 2^128, H = floor(D / 2^128). T = Poseidon(C, secret, L, H).
* Public signals in verifier order are `[C, T, W, L, H]`. The Registry independently derives W, L and H and checks C against storage for payments. Exact digest halves avoid reducing a 256-bit hash into one scalar. The circuit binds both halves through T. Registration and reset prove knowledge of the new C. The reset email separately binds C to the requested replacement.

All digests use Keccak-256 of Solidity `abi.encode`. The domain is Keccak-256 of the UTF-8 string `Checkout.v2`. The common prefix is domain, chain ID, Registry, implementation, wallet and uint8 operation. Register (0) and reset (2) append current nonce and deadline. Pay (1) appends the static tuple (token, recipient, amount in base units, nonce, deadline). The only allowed effect is a transfer of exactly that amount. Compare [browser encoding](frontend/lib/protocol.mjs) with [Registry](src/Registry.sol) and the differential checks in the [local experiment](evaluation/performance/local.mjs).

The phase-one file matches the published power-12 checksum in the [snarkjs documentation](https://github.com/iden3/snarkjs). The checked-in phase-two proving key contains one local research contribution. The rebuild verifies that contribution and the circuit relation. It cannot establish honest destruction of setup randomness. A separately reviewed ceremony, new verifier and deployment would be needed before considering real value. For an isolated alternate setup, `bash zk/build.sh --new-key` replaces the local generated verifier and browser key. Use `make zk-build` to restore the reference set.

## Local identification and PIN handling

Enrollment and matching use Human.js on the device. There is a single connected wallet and an encrypted local reference per deployment, wallet and commitment. The browser averages accepted frames and compares the normalized vector by cosine similarity. The browser sends only the specified payment and proof to the relay. An embedding is sensitive biometric data. The application has no server-side biometric search. An earlier hosted database may still contain historical wallet-linked embeddings.

A random secret makes PIN-only enumeration against the public commitment insufficient under the stated secret-confidentiality assumption. **A six-digit PIN alone has only one million possibilities.** Loss of the secret restores the possibility of offline guessing. The stock UI expires a face match after one minute or on a profile change and pauses PIN attempts in the same tab for 30 seconds after five consecutive commitment mismatches. Both controls are bypassable outside this UI. There is no on-chain PIN lockout and no claim of hardware-backed protection. Failed proof attempts do not consume state. Invalid calls cannot reliably rate-limit offline work. The local profile uses AES-GCM with a fresh IV and a non-extractable CryptoKey in the same IndexedDB origin. Browser compromise, malicious scripts or an unlocked stolen device can still expose plaintext. The prototype stages profiles by new commitment before sending transactions so an interrupted operation cannot overwrite the active profile. Failed attempts may leave encrypted profiles until local deletion.

## Email-assisted PIN reset

The wallet stores `keccak256(abi.encode(wallet, blind, normalizedMailbox))` where the browser generates a separate random 32-byte blind. The supported convention is trimmed, lowercased ASCII. Restrict tests to providers whose local parts are case-insensitive. Disclosure of the blind enables dictionary testing. The selected prover receives the original email and blind. The browser sends the raw message for proving only when the user submits it. The blinding value is never the PIN secret.

The challenge is Keccak-256 of the ABI encoding of reset digest, old C, new C, email verifier address, current mailbox commitment and binding version. Both subject and plain-text body must contain the exact displayed line. The session is identified by the current nonce, replacement commitment and deadline. Sender matching uses the vlayer-verified email. The verifier pins its original router, rejects fake seals and checks the expected journal size. The Registry recomputes the challenge for the calling wallet. Replaying the same evidence cannot approve a different credential. After a successful reset the nonce changes. A historical approval remains recorded but is unusable. A payment, pause, resume or rebinding also invalidates the old challenge.

[DKIM](https://www.rfc-editor.org/rfc/rfc6376.html) authenticates a signing domain. Wallet authorization is independently required. The SDK prechecks alignment. After the vlayer email precompile verifies the message, the prover also checks the SDK-supplied header block (up to 32 KiB). It requires a single From, Subject and DKIM-Signature, exact sender-domain alignment, RSA-SHA256, signed From and Subject fields, and no body-length tag. This deliberately narrow profile can reject otherwise valid providers. DNS, key trust, signature verification, MIME decoding and canonicalization still depend on the prover stack. Confirm interoperability with a real test provider before relying on it. The prototype has not established these properties on a live service. A signed email does not rotate a private key or displace a compromised signing key.

## Residual threats

| Capability | Enforced boundary and remaining exposure |
| --- | --- |
| Knows the PIN only | The delegated payment credential also requires the independent 128-bit secret. This assumes a trusted origin and random generation. |
| Obtains only the device secret | The public commitment can validate offline guesses over at most one million PINs. The tab cooldown provides no protection here. |
| Obtains both witness inputs | An attacker can generate a valid payment proof without the camera while delegation remains enabled. The transfer is bound to its terms, but the attacker can choose those terms when creating a new proof. This does not confer the EOA signing key. |
| Bypasses the camera alone | The contract still requires the payment proof. A face match protects the interface only. |
| Malicious relay, mempool observer or front-runner | A copied valid payment may execute first, once, with the same parameters. Censorship, ordering, gas griefing and metadata leakage remain possible. |
| Compromised backend or database | A relay lacks the proof witness and owner key. Malicious frontend delivery, a dishonest RPC or legacy database disclosure can still affect users. Use independently verified addresses and trusted wallet prompts. |
| Stolen session or compromised client | Same-origin code can use the local key and observe PIN entry. Pause using a trusted wallet and clear the designation. Losing the browser profile disables the current local workflow. |
| Intercepted email or compromised provider | Exact reset binding and wallet approval limit unauthorized changes. Provider, DNS, routing and proof-system failures can block recovery. Combined signer and mailbox compromise is outside the guarantee. |
| Malicious token, verifier or setup | The selected contracts and setup are trust assumptions. A malicious implementation or leaked setup randomness can invalidate the argument. No independent audit is claimed. |
