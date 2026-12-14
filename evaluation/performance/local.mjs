// Isolated local test. No external RPC, private key, existing accounts or real funds.
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { createPublicClient, createWalletClient, http, zeroAddress } from "viem";
import { foundry } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { groth16 } from "snarkjs";
import { operationDigest, witness, toSolidity } from "../../frontend/lib/protocol.mjs";

const benchmark = process.argv.includes("--benchmark");
const paired = process.argv.includes("--paired");
if (paired && benchmark) throw new Error("Choose a single benchmark mode");
const warmups = benchmark || paired ? 5 : 0;
const runs = benchmark || paired ? 100 : 1;
const load = (path) => JSON.parse(readFileSync(path));
const artifact = (name, file = name) => load("out/" + file + ".sol/" + name + ".json");
const vk = load("zk/build/verification_key.json");
const wasm = readFileSync("frontend/public/zk/pinVerification.wasm");
const zkey = readFileSync("frontend/public/zk/pinVerification.zkey");
const anvil = "./node_modules/.bin/anvil";
const port = 20000 + Math.floor(Math.random() * 20000);
const node = spawn(
  anvil,
  ["--host", "127.0.0.1", "--port", String(port), "--hardfork", "prague", "--silent"],
  { stdio: ["ignore", "ignore", "inherit"] },
);
const rpc = {
  chain: foundry,
  transport: http("http://127.0.0.1:" + port, { retryCount: 0 }),
  pollingInterval: 10,
  cacheTime: 0,
};
const client = createPublicClient(rpc);
const account = () => createWalletClient({ ...rpc, account: privateKeyToAccount(generatePrivateKey()) });
const owner = account(),
  sponsor = account(),
  wallet = owner.account.address;
const merchant = account().account.address;
const pin = "004873",
  secret = BigInt("0x" + generatePrivateKey().slice(2, 34));
const checks = {};
const gas = {};
const samples = [];
const lifecycle = [];
async function receipt(hash, expected = "success") {
  // Anvil automines. Read the receipt directly instead of relying on a
  // subsequent block notification after the last transaction in a batch.
  const end = performance.now() + 30000;
  for (;;) {
    try {
      const r = await client.getTransactionReceipt({ hash });
      assert.equal(r.status, expected);
      return r;
    } catch (err) {
      if (err.name !== "TransactionReceiptNotFoundError" || performance.now() >= end) throw err;
      await wait(10);
    }
  }
}
async function deploy(spec, args = []) {
  const r = await receipt(
    await sponsor.deployContract({ abi: spec.abi, bytecode: spec.bytecode.object, args }),
  );
  return { address: r.contractAddress, abi: spec.abi };
}
const read = (contract, functionName, ...args) =>
  client.readContract({ ...contract, functionName, args });
async function send(from, contract, functionName, args, expected = "success") {
  const hash = await from.writeContract({ ...contract, functionName, args, gas: 1000000n });
  return Number((await receipt(hash, expected)).gasUsed);
}
async function designate(address, signer = owner) {
  const wallet = signer.account.address;
  const auth = await signer.signAuthorization({ contractAddress: address });
  const hash = await sponsor.sendTransaction({
    to: wallet,
    data: "0x",
    authorizationList: [auth],
    gas: 150000n,
  });
  const r = await receipt(hash);
  const code = await client.getCode({ address: wallet });
  assert.equal(
    code ?? "0x",
    address === zeroAddress ? "0x" : "0xef0100" + address.slice(2).toLowerCase(),
  );
  return Number(r.gasUsed);
}
const prove = (input) =>
  groth16.fullProve(input, wasm, zkey, undefined, undefined, { singleThread: true });
function environment() {
  return {
    started,
    receiptPolicy: "immediate eth_getTransactionReceipt, 10 ms retries on missing receipt, 30 s timeout",
    versions: Object.fromEntries(
      ["viem", "snarkjs", "circom2"].map((name) => [
        name,
        load("node_modules/" + name + "/package.json").version,
      ]),
    ),
    node: process.version,
    cpu: os.cpus()[0].model,
    logicalCPUs: os.cpus().length,
    os: os.platform() + " " + os.release(),
    network: "Anvil Prague, loopback, automine, one receipt",
    anvil: execFileSync(anvil, ["--version"], { encoding: "utf8" }).split("\n")[0],
    chainId: foundry.id,
    threadMode: "single-thread prover",
    warmups,
    runs,
    artifacts: readFileSync("zk/build/SHA256SUMS", "utf8").trim().split("\n"),
  };
}

// Both intervals use the same helper from writeContract through a successful receipt.
// Provisioning, proving, conversion, delegation and checks are outside each interval.
async function pairedRun(reg, implementation, token, abi) {
  const pairs = [];
  const value = 7n;
  for (let i = -warmups; i < runs; i++) {
    const user = account();
    const w = user.account.address;
    await client.request({ method: "anvil_setBalance", params: [w, "0x56BC75E2D63100000"] });
    await send(sponsor, token, "mint", [w, value]);
    const ctx = {
      chainId: foundry.id,
      registry: reg.address,
      delegation: implementation,
      wallet: w,
      nonce: 0n,
      deadline: (await client.getBlock()).timestamp + 180n,
    };
    const create = toSolidity(await prove(witness(w, pin, secret, operationDigest(ctx, "register"))));
    const t0 = performance.now();
    const registerGas = await send(user, reg, "register", [create, ctx.deadline]);
    const registerMs = performance.now() - t0;
    assert.equal(await read(reg, "nextNonce", w), 1n);
    await designate(implementation, user);
    const args = {
      token: token.address,
      recipient: merchant,
      amount: value,
      nonce: 1n,
      deadline: ctx.deadline,
    };
    const digest = operationDigest({ ...ctx, nonce: 1n }, "pay", args);
    const proof = toSolidity(await prove(witness(w, pin, secret, digest)));
    const call = { address: w, abi };
    const t1 = performance.now();
    const paymentGas = await send(sponsor, call, "agree", [proof, args]);
    const paymentMs = performance.now() - t1;
    assert.equal(await read(reg, "nextNonce", w), 2n);
    assert.equal(await read(token, "balanceOf", w), 0n);
    assert.equal(await read(token, "balanceOf", merchant), BigInt(i + warmups + 1) * value);
    if (i >= 0) pairs.push({ run: i + 1, registerMs, paymentMs, registerGas, paymentGas });
    if (i >= 0 && (i + 1) % 25 === 0) console.log("Completed pairs", i + 1);
  }
  const dest = "evaluation/private/paired.json";
  mkdirSync("evaluation/private", { recursive: true });
  writeFileSync(dest, JSON.stringify({ environment: environment(), pairs }, null, 2) + "\n");
  console.log({ runs, dest });
}

async function execute() {
  for (let i = 0; i < 100; i++) {
    if (node.exitCode !== null) throw new Error("Anvil exited");
    try {
      if ((await client.getChainId()) === foundry.id) break;
    } catch {}
    await wait(50);
  }
  assert.equal(await client.getChainId(), foundry.id);
  for (const c of [owner, sponsor])
    await client.request({
      method: "anvil_setBalance",
      params: [c.account.address, "0x56BC75E2D63100000"],
    });
  const zk = await deploy(artifact("Groth16Verifier", "verifier"));
  const email = await deploy(artifact("MockEmailVerifier"));
  const token = await deploy(artifact("MockUSDC"));
  const reg = await deploy(artifact("Registry"), [zk.address, email.address, token.address]);
  const implementation = await read(reg, "delegation");
  const delegated = { address: wallet, abi: artifact("Delegation").abi };
  if (paired) return pairedRun(reg, implementation, token, delegated.abi);
  const context = async () => ({
    chainId: foundry.id,
    registry: reg.address,
    delegation: implementation,
    wallet,
    nonce: await read(reg, "nextNonce", wallet),
    deadline: (await client.getBlock()).timestamp + 180n,
  });
  const ctx = await context();
  const digest = operationDigest(ctx, "register");
  assert.equal(digest, await read(reg, "credentialDigest", wallet, false, ctx.deadline));
  const registration = await prove(witness(wallet, pin, secret, digest));
  const regProof = toSolidity(registration);
  gas.register = await send(owner, reg, "register", [regProof, ctx.deadline]);
  gas.delegationSetup = await designate(implementation);
  gas.emailBindingMock = await send(owner, email, "setEmailHash", ["0x" + "11".repeat(32)]);
  await send(sponsor, token, "mint", [wallet, 10000000n]);
  const merchantAmount = 7n;
  for (let i = -warmups; i < runs; i++) {
    const t0 = performance.now();
    const c = await context();
    const payment = {
      token: token.address,
      recipient: merchant,
      amount: merchantAmount,
      nonce: c.nonce,
      deadline: c.deadline,
    };
    const digest = operationDigest(c, "pay", payment);
    const input = witness(wallet, pin, secret, digest);
    const t1 = performance.now();
    const generated = await prove(input);
    const t2 = performance.now();
    const proof = toSolidity(generated);
    const hash = await sponsor.writeContract({
      ...delegated,
      functionName: "agree",
      args: [proof, payment],
      gas: 1000000n,
    });
    const t3 = performance.now();
    const r = await receipt(hash);
    const t4 = performance.now();
    const valid = await groth16.verify(vk, generated.publicSignals, generated.proof);
    const t5 = performance.now();
    assert.equal(valid, true);
    assert.equal(await read(reg, "paymentDigest", wallet, payment), digest);
    if (i >= 0)
      samples.push({
        run: i + 1,
        prepareMs: t1 - t0,
        proveMs: t2 - t1,
        submitMs: t3 - t2,
        receiptMs: t4 - t3,
        totalMs: t4 - t0,
        separateVerifyMs: t5 - t4,
        gas: Number(r.gasUsed),
      });
    if (i === 0) {
      gas.revertedReplay = await send(sponsor, delegated, "agree", [proof, payment], "reverted");
      checks.replayRejected = true;
      assert.equal(await read(reg, "nextNonce", wallet), c.nonce + 1n);
      for (let j = 0; j < generated.publicSignals.length; ++j) {
        const signals = generated.publicSignals.map(BigInt);
        signals[j] += 1n;
        assert.equal(await read(zk, "verifyProof", proof.a, proof.b, proof.c, signals), false);
      }
      checks.allFiveSignalsBound = true;
    }
  }
  assert.equal(await read(token, "balanceOf", merchant), BigInt(runs + warmups) * merchantAmount);
  checks.directWithoutCamera = true;
  const c = await context();
  const pay = {
    token: token.address,
    recipient: merchant,
    amount: 1n,
    nonce: c.nonce,
    deadline: c.deadline,
  };
  const payDigest = operationDigest(c, "pay", pay);
  const p = toSolidity(await prove(witness(wallet, pin, secret, payDigest)));
  const test = (proof, payment = pay, address = wallet) =>
    client.simulateContract({
      ...delegated,
      address,
      account: sponsor.account,
      functionName: "agree",
      args: [proof, payment],
    });
  await test(p);
  for (const patch of [
    { amount: 2n },
    { recipient: sponsor.account.address },
    { deadline: c.deadline + 1n },
    { token: reg.address },
    { nonce: c.nonce + 1n },
  ])
    await assert.rejects(test(p, { ...pay, ...patch }), /revert/i);
  for (const patch of [{ chainId: 1 }, { registry: token.address }, { delegation: reg.address }]) {
    const altered = operationDigest({ ...c, ...patch }, "pay", pay);
    await assert.rejects(
      test(toSolidity(await prove(witness(wallet, pin, secret, altered)))),
      /revert/i,
    );
  }
  await assert.rejects(test(p, pay, implementation), /revert/i);
  await assert.rejects(test(regProof), /revert/i);
  await assert.rejects(
    test(toSolidity(await prove(witness(wallet, pin, secret + 1n, payDigest)))),
    /revert/i,
  );
  await assert.rejects(
    test(toSolidity(await prove(witness(wallet, "000000", secret, payDigest)))),
    /revert/i,
  );
  await assert.rejects(test({ ...p, a: [0n, 0n] }), /revert/i);
  checks.domainParametersPinSecretAndProof = true;
  const reset = toSolidity(
    await prove(witness(wallet, "009123", secret + 2n, operationDigest(c, "reset"))),
  );
  const challenge = await read(reg, "recoveryChallenge", wallet, reset.commitment, c.deadline);
  await send(owner, reg, "recover", [reset, c.deadline], "reverted");
  await send(sponsor, email, "approve", [wallet, challenge]);
  await send(owner, reg, "recover", [reset, c.deadline + 1n], "reverted");
  gas.resetWithMockApproval = await send(owner, reg, "recover", [reset, c.deadline]);
  await send(owner, reg, "recover", [reset, c.deadline], "reverted");
  assert.equal(await read(reg, "commitmentOf", wallet), reset.commitment);
  await assert.rejects(test(p), /revert/i);
  checks.resetWithMockApproval = true;
  gas.revoke = await designate(zeroAddress);
  checks.designationCleared = true;
  // Separate cohort with fresh wallets. Keep provisioning and proof generation
  // outside transaction timings, and identify the email test double explicitly.
  if (benchmark) {
    const prover = await deploy(artifact("EmailDomainProver"));
    const bindings = await deploy(artifact("EmailDomainVerifier", "EmailProofVerifier"), [
      prover.address,
    ]);
    for (let i = -warmups; i < runs; i++) {
      const user = account(),
        w = user.account.address;
      await client.request({ method: "anvil_setBalance", params: [w, "0x56BC75E2D63100000"] });
      const local = { ...(await context()), wallet: w, nonce: 0n };
      const record = { run: i + 1 };
      async function measure(label, fn) {
        const start = performance.now();
        record[label + "Gas"] = await fn();
        record[label + "Ms"] = performance.now() - start;
      }
      const create = toSolidity(
        await prove(witness(w, pin, secret, operationDigest(local, "register"))),
      );
      await measure("register", () => send(user, reg, "register", [create, local.deadline]));
      await measure("delegate", () => designate(implementation, user));
      const binding = "0x" + "45".repeat(32);
      await measure("bindEmail", () => send(user, bindings, "setEmailHash", [binding]));
      await send(user, email, "setEmailHash", [binding]);
      const replacement = toSolidity(
        await prove(
          witness(w, "009123", secret + 2n, operationDigest({ ...local, nonce: 1n }, "reset")),
        ),
      );
      const challenge = await read(reg, "recoveryChallenge", w, replacement.commitment, local.deadline);
      await send(sponsor, email, "approve", [w, challenge]);
      await measure("resetMock", () => send(user, reg, "recover", [replacement, local.deadline]));
      await measure("revertedReset", () =>
        send(user, reg, "recover", [replacement, local.deadline], "reverted"),
      );
      if (i >= 0) lifecycle.push(record);
      if ((i + 1) % 25 === 0 && i > 0) console.log("Completed lifecycle rows", i + 1);
    }
  }
  const result = {
    environment: environment(),
    checks,
    gas,
    samples,
    lifecycle,
  };
  const dest = "evaluation/private/" + (benchmark ? "local" : "smoke") + ".json";
  mkdirSync("evaluation/private", { recursive: true });
  writeFileSync(dest, JSON.stringify(result, null, 2) + "\n");
  console.log({ checks, gas, runs, dest });
}
const started = new Date().toISOString();
try {
  await execute();
} finally {
  node.kill("SIGTERM");
  await globalThis.curve_bn128?.terminate();
}
