# Read-only Arbitrum Sepolia check

The [record](arbitrum-sepolia.json) identifies block 337417224 on chain 421614 by its full hash. Two public RPCs (the [rollup RPC](https://docs.arbitrum.io/chain-info) and PublicNode) agreed on the block hash and the ArbSys response 0x74 (116). Nitro [adds 55](https://github.com/OffchainLabs/nitro/blob/master/precompiles/ArbSys.go) in this getter. The corresponding ArbOS version was **61**. Always state the block. The historical deployment may have used a different release.

Run the following command from the project root with a provider supporting historical state and EIP-7702 authorization lists. The default is the public endpoint in viem. Set ARBITRUM_SEPOLIA_RPC_URL to choose another.

```sh
node script/chain-check.mjs 337417224 --simulate
```

1. Read the selected block, ArbSys, the vlayer testnet router, its Groth16 verifier and image repository. Compare the addresses to TestnetStableDeployment in the pinned vlayer SDK. Record Keccak-256 hashes of the runtime code. Abort on a missing dependency or a changed block hash.
2. The optional simulation generates a new disposable address with no code. An ordinary eth_call of the router getter on this account returns no data. A second eth_call applies a chain-specific authorization pointing to the deployed router. The call now returns the expected Groth16 verifier address. The account remains empty after simulation. Only the read-only RPC simulation uses this throwaway authorization. No transaction was broadcast.
3. The rollup RPC returned the saved simulation result. A repeat of the full script against PublicNode encountered HTTP 403. The two-provider agreement applies to the preliminary version and block reads only.

[ArbOS 40](https://docs.arbitrum.io/run-a-node/arbos-releases/arbos40) documents the addition of the delegation feature. The simulation exercises that behavior in a read-only context. It establishes neither inclusion of a type-4 transaction nor a Checkout deployment, trusted vlayer service, finality time, transaction fee or live email proof. To evaluate these, use an authorized test keystore and independent endpoint checks per the project README. Record deployment hashes, actual wallet code, chain time and receipt depth with the run.
