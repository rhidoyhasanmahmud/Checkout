// Loopback only. Disposable keystore, demo token, real verifier and no camera.
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { createPublicClient, createWalletClient, http, encodeFunctionData, getAddress } from "viem";
import { arbitrumSepolia as chain } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { groth16 } from "snarkjs";
import { operationDigest, witness, toSolidity } from "../../frontend/lib/protocol.mjs";
const dir = mkdtempSync(tmpdir() + "/checkout-ui-");
const path = dir + "/.foundry/keystores";
mkdirSync(path, { recursive: true });
const port = 20000 + 2 * Math.floor(Math.random() * 10000);
const node = spawn(
  "./node_modules/.bin/anvil",
  ["--host", "127.0.0.1", "--port", String(port), "--hardfork", "prague", "--chain-id", "421614", "--silent"],
  { stdio: "ignore" },
);
const url = "http://127.0.0.1:" + port;
const rpc = { chain, transport: http(url, { retryCount: 0 }), cacheTime: 0, pollingInterval: 20 };
const client = createPublicClient(rpc);
const key = generatePrivateKey();
const sponsor = createWalletClient({ ...rpc, account: privateKeyToAccount(key) });
const env = {
  PATH: process.env.PATH,
  HOME: dir,
  ARBITRUM_SEPOLIA_RPC_URL: url,
  ETH_KEYSTORE_ACCOUNT: "temporary",
  ETH_PASSWORD: dir + "/pwd",
  NEXT_TELEMETRY_DISABLED: "1",
};
const cast = (...args) =>
  execFileSync("node_modules/.bin/cast", args, { env, encoding: "utf8", timeout: 15000 }).trim();
const artifact = (name, file = name) => JSON.parse(readFileSync("out/" + file + ".sol/" + name + ".json"));
async function deploy(x, args = []) {
  const hash = await sponsor.deployContract({ abi: x.abi, bytecode: x.bytecode.object, args });
  return {
    address: (await client.waitForTransactionReceipt({ hash, timeout: 10000 })).contractAddress,
    abi: x.abi,
  };
}
let front;
try {
  for (let i = 0; i < 100; i++) {
    if (node.exitCode !== null) throw Error("Cannot start isolated Anvil");
    try {
      if ((await client.getChainId()) === chain.id) break;
    } catch {}
    await wait(50);
  }
  assert.equal(await client.getChainId(), chain.id);
  const pw = generatePrivateKey();
  writeFileSync(env.ETH_PASSWORD, pw, { mode: 0o600 });
  cast("wallet", "new", path, "temporary", "--unsafe-password", pw);
  const wallet = getAddress(cast("wallet", "address", "--account", "temporary"));
  for (const a of [sponsor.account.address, wallet])
    await client.request({ method: "anvil_setBalance", params: [a, "0x56BC75E2D63100000"] });
  const v = await deploy(artifact("Groth16Verifier", "verifier"));
  const e = await deploy(artifact("MockEmailVerifier"));
  const t = await deploy(artifact("MockUSDC"));
  const r = await deploy(artifact("Registry"), [v.address, e.address, t.address]);
  const d = await client.readContract({ ...r, functionName: "delegation" });
  const recipient = privateKeyToAccount(generatePrivateKey()).address;
  Object.assign(env, {
    NEXT_PUBLIC_PAYMENT_TOKEN_ADDRESS: t.address,
    NEXT_PUBLIC_MERCHANT_ADDRESS: recipient,
    NEXT_PUBLIC_REGISTRY_ADDRESS: r.address,
    NEXT_PUBLIC_DELEGATION_ADDRESS: d,
    RELAYER_PRIVATE_KEY: key,
  });
  const manage = (action) =>
    execFileSync("bash", ["script/designate.sh", "temporary", action], {
      input: wallet + "\n",
      env,
      timeout: 20000,
    });
  manage("enable");
  console.log("Cast 7702 designation OK");
  const header = {
    wallet,
    chainId: chain.id,
    registry: r.address,
    delegation: d,
    nonce: 0n,
    deadline: (await client.getBlock()).timestamp + 240n,
  };
  const proof = async (op, p) =>
    toSolidity(
      await groth16.fullProve(
        witness(wallet, "012345", 555555n, operationDigest(header, op, p)),
        "frontend/public/zk/pinVerification.wasm",
        "frontend/public/zk/pinVerification.zkey",
        undefined,
        undefined,
        { singleThread: true },
      ),
    );
  const send = async (name, args) => {
    const calldata = encodeFunctionData({ ...r, functionName: name, args });
    cast(
      "send",
      r.address,
      "--data",
      calldata,
      "--account",
      "temporary",
      "--rpc-url",
      url,
      "--gas-limit",
      "700000",
    );
  };
  await send("register", [await proof("register"), header.deadline]);
  await client.waitForTransactionReceipt({
    hash: await sponsor.writeContract({ ...t, functionName: "mint", args: [wallet, 999n] }),
    timeout: 10000,
  });
  header.nonce = 1n;
  const payment = { amount: 5n, token: t.address, recipient, nonce: 1n, deadline: header.deadline };
  const p = await proof("pay", payment);
  const data = encodeFunctionData({
    abi: artifact("Delegation").abi,
    functionName: "agree",
    args: [p, payment],
  });
  front = spawn("node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", String(port + 1)], {
    env,
    cwd: "frontend",
    stdio: "ignore",
  });
  const post = (route, payload) =>
    fetch("http://127.0.0.1:" + (port + 1) + "/api/" + route, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  for (let i = 0; i < 100; i++) {
    try {
      let res = await post("status/wallet", { walletAddress: wallet });
      if ((await res.json()).registered) break;
    } catch {}
    await wait(100);
  }
  const mismatch = encodeFunctionData({
    abi: artifact("Delegation").abi,
    functionName: "agree",
    args: [p, { ...payment, amount: 6n }],
  });
  const invalid = await post("delegation/agree", { wallet, data: mismatch });
  assert.equal(invalid.status, 422);
  assert.equal(await client.readContract({ ...t, functionName: "balanceOf", args: [recipient] }), 0n);
  const res = await post("delegation/agree", { wallet, data });
  console.log("Relay status", res.status);
  assert.equal(res.status, 200);
  assert.equal(await client.readContract({ ...t, functionName: "balanceOf", args: [recipient] }), 5n);
  const replay = await post("delegation/agree", { wallet, data });
  assert.equal(replay.status, 422);
  assert.equal(await client.readContract({ ...t, functionName: "balanceOf", args: [recipient] }), 5n);
  console.log("Next API receipt and replay OK");
  await send("setPaused", [true]);
  manage("revoke");
  console.log("Cast 7702 revocation OK");
} finally {
  front?.kill("SIGTERM");
  node.kill("SIGTERM");
  rmSync(dir, { recursive: true, force: true });
  await globalThis.curve_bn128?.terminate();
}
