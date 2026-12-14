// Read-only evidence collection. Pin the actual block for every external run.
import { createPublicClient, getAddress, http, parseAbi, toHex } from "viem";
import { arbitrumSepolia } from "viem/chains";
import assert from "node:assert/strict";
const rpc = process.env.ARBITRUM_SEPOLIA_RPC_URL;
if (!rpc) throw new Error("Set ARBITRUM_SEPOLIA_RPC_URL");
const client = createPublicClient({ chain: arbitrumSepolia, transport: http(rpc) });
const chainId = await client.getChainId();
assert.equal(chainId, 421614);
const blockNumber = process.argv[2] ? BigInt(process.argv[2]) : await client.getBlockNumber();
const block = await client.getBlock({ blockNumber });
const version = await client.readContract({
  address: toHex(100, { size: 20 }),
  abi: parseAbi(["function arbOSVersion() view returns (uint256)"]),
  functionName: "arbOSVersion",
  blockNumber,
});
const registry = getAddress(process.env.NEXT_PUBLIC_REGISTRY_ADDRESS);
const delegate = await client.readContract({
  address: registry,
  abi: parseAbi(["function delegation() view returns (address)"]),
  functionName: "delegation",
  blockNumber,
});
assert.equal(delegate, getAddress(process.env.NEXT_PUBLIC_DELEGATION_ADDRESS));
const data = {
  chainId,
  blockNumber: String(blockNumber),
  blockHash: block.hash,
  timestamp: String(block.timestamp),
  arbSysVersion: String(version),
  nitroArbOS: String(version - 55n),
  registry,
  delegate,
};
if (process.env.TEST_WALLET) {
  const code = await client.getCode({ address: getAddress(process.env.TEST_WALLET), blockNumber });
  data.designationMatches = code === "0xef0100" + delegate.slice(2).toLowerCase();
}
console.log(JSON.stringify(data, null, 2));
