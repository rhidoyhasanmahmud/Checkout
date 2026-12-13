import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { wtns } from "snarkjs";
import { eligible, cosine, threshold } from "../frontend/lib/match.mjs";
import { witness } from "../frontend/lib/protocol.mjs";

test("frame policy rejects missing liveness, spoof or invalid vector", () => {
  const frame = { score: 0.9, real: 0.91, live: 0.81, embedding: [1, 2] };
  assert.ok(eligible(frame));
  for (const patch of [{ real: 0.4 }, { live: undefined }, { live: 0.79 }, { embedding: [NaN] }])
    assert.ok(!eligible({ ...frame, ...patch }));
  assert.equal(cosine([1, 0], [1, 0]), 1);
  for (const vector of [[0, 0], [1], [NaN, 1], [0, 1]]) assert.ok(cosine([1, 0], vector) < threshold);
});

test("PIN syntax and full digest split", () => {
  const z = witness("0x01", "000001", 1n, (1n << 256n) - 1n);
  assert.equal(z.pin, "1");
  assert.equal(z.digestLo, z.digestHi);
  assert.equal(BigInt(z.digestLo), (1n << 128n) - 1n);
  for (const pin of ["1", "1234567", "-12345", "1e0001", 123456])
    assert.throws(() => witness(1, pin, 1n, 2n));
});

test("circuit rejects out-of-range PINs and device secrets independently of the UI", async () => {
  const wasm = readFileSync("frontend/public/zk/pinVerification.wasm");
  const input = witness(1, "999999", 1n, 2n);
  const calc = (patch) => wtns.calculate({ ...input, ...patch }, wasm, { type: "mem" });
  await calc({});
  for (const patch of [
    { pin: "1000000" },
    { pin: "-1" },
    { deviceSecret: "0" },
    { deviceSecret: String(1n << 128n) },
  ])
    await assert.rejects(calc(patch));
});
