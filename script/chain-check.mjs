// No broadcast or user key. Verify one fixed block and the router in the pinned SDK.
import assert from "node:assert/strict";
import { createPublicClient, encodeFunctionData, getAddress, http, keccak256, parseAbi, toHex } from "viem";
import { arbitrumSepolia as chain } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const router = "0x7925a78734Fc7f2cb69d7E03d81467BB851f9Eb8";
const groth16 = "0x9AdE0B5F34402AeFdcBE1a8733d5995Ff827f586";
const repo = "0x0cFfdB4e737F00Ef57b4c61dBfBb334B3a416519";
const client = createPublicClient({
  chain,
  cacheTime: 0,
  transport: http(process.env.ARBITRUM_SEPOLIA_RPC_URL),
});
assert.equal(await client.getChainId(), chain.id);
const height = process.argv.slice(2).find((arg) => arg !== "--simulate");
const blockNumber = height ? BigInt(height) : await client.getBlockNumber();
const block = await client.getBlock({ blockNumber });
const at = { blockNumber };
const rpcVersion = await client.readContract({
  ...at,
  address: toHex(100, { size: 20 }),
  abi: parseAbi(["function arbOSVersion() view returns (uint256)"]),
  functionName: "arbOSVersion",
});
// Nitro adds 55 in ArbSys.arbOSVersion(), unlike other version APIs.
assert.ok(rpcVersion >= 56n);
const getter = {
  abi: parseAbi(["function GROTH16_PROOF_VERIFIER() view returns (address)"]),
  functionName: "GROTH16_PROOF_VERIFIER",
};
const [verifier, repository, ...contracts] = await Promise.all([
  client.readContract({ ...at, address: router, ...getter }),
  client.readContract({
    ...at,
    address: router,
    abi: parseAbi(["function imageIdRepository() view returns (address)"]),
    functionName: "imageIdRepository",
  }),
  ...[router, groth16, repo].map(async (address) => {
    const code = await client.getCode({ ...at, address });
    assert.ok(code && code !== "0x", "Missing dependency " + address);
    return { address, codeHash: keccak256(code) };
  }),
]);
assert.equal(verifier, groth16);
assert.equal(repository, repo);
const report = {
  chainId: chain.id,
  blockNumber: Number(blockNumber),
  blockHash: block.hash,
  blockTime: new Date(Number(block.timestamp) * 1000).toISOString(),
  arbSysVersion: Number(rpcVersion),
  nitroArbOS: Number(rpcVersion - 55n),
  router: contracts[0],
  groth16: contracts[1],
  repository: contracts[2],
};
if (process.argv.includes("--simulate")) {
  // Only a newly generated, empty account. The sole call is an immutable
  // read on the SDK router. No transaction is signed, funded or sent.
  const disposable = privateKeyToAccount(generatePrivateKey());
  const to = disposable.address;
  const data = encodeFunctionData(getter);
  const auth = await disposable.signAuthorization({ chainId: chain.id, nonce: 0, contractAddress: router });
  const call = { ...at, to, data };
  assert.ok(!(await client.getCode({ ...at, address: to })));
  assert.equal((await client.call(call)).data, undefined);
  const output = await client.call({ ...call, authorizationList: [auth] });
  assert.equal(getAddress("0x" + output.data.slice(-40)), groth16);
  assert.ok(!(await client.getCode({ ...at, address: to })));
  report.simulatedRouterGetter = {
    authority: "fresh empty account",
    before: "0x",
    delegatedReturn: groth16,
    method: "eth_call with authorizationList",
    broadcast: false,
  };
}
assert.equal((await client.getBlock(at)).hash, block.hash, "Block changed");
console.log(JSON.stringify(report, null, 2));
