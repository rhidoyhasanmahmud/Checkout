// Shared by browser proving, the relay and the local Anvil experiment.
import { encodeAbiParameters, keccak256, parseAbiParameters, stringToHex } from "viem";

const domain = keccak256(stringToHex("Checkout.v2"));
const header = "bytes32,uint256,address,address,address,uint8";
const mask = (1n << 128n) - 1n;

export function operationDigest(
  { chainId, registry, delegation, wallet, nonce, deadline },
  action,
  payment,
) {
  const fields = [domain, BigInt(chainId), registry, delegation, wallet];
  if (action === "pay") {
    const types = parseAbiParameters(header + ",address,address,uint256,uint256,uint256");
    return keccak256(
      encodeAbiParameters(types, [
        ...fields,
        1,
        payment.token,
        payment.recipient,
        BigInt(payment.amount),
        BigInt(nonce),
        BigInt(deadline),
      ]),
    );
  }
  if (action !== "register" && action !== "reset") throw new Error("Unknown operation");
  return keccak256(
    encodeAbiParameters(parseAbiParameters(header + ",uint256,uint256"), [
      ...fields,
      action === "reset" ? 2 : 0,
      BigInt(nonce),
      BigInt(deadline),
    ]),
  );
}

export function witness(wallet, pin, secret, digest) {
  if (typeof pin !== "string" || !/^[0-9]{6}$/.test(pin)) throw new Error("Enter six digits");
  if (BigInt(secret) <= 0n || BigInt(secret) > mask) throw new Error("Invalid device secret");
  const hash = BigInt(digest);
  return {
    wallet: BigInt(wallet).toString(),
    pin: BigInt(pin).toString(),
    deviceSecret: BigInt(secret).toString(),
    digestLo: (hash & mask).toString(),
    digestHi: (hash >> 128n).toString(),
  };
}

export function toSolidity({ proof, publicSignals }) {
  if (publicSignals.length !== 5) throw new Error("Unexpected proof format");
  const [commitment, tag] = publicSignals.map(BigInt);
  const pair = (p) => [BigInt(p[0]), BigInt(p[1])];
  return {
    a: pair(proof.pi_a),
    b: [pair(proof.pi_b[0]).reverse(), pair(proof.pi_b[1]).reverse()],
    c: pair(proof.pi_c),
    commitment,
    tag,
  };
}
