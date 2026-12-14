import { EthereumWalletConnector, isEthereumWallet } from "@dynamic-labs/ethereum";
import {
  encodeAbiParameters,
  parseAbiParameters,
  keccak256,
  createPublicClient,
  getAddress,
  http,
  isAddress,
  zeroAddress,
  type Hex,
  type Address,
} from "viem";
import { arbitrumSepolia } from "viem/chains";
import { registryAbi, emailAbi } from "./contracts";
import { loadProfile, profileId } from "./device";
import { checkCooldown, normalizeMailbox, recordPinResult } from "./session.mjs";
import { operationDigest, toSolidity, witness } from "./protocol.mjs";

export const chain = arbitrumSepolia;
export const reader = createPublicClient({
  chain,
  transport: http(process.env.NEXT_PUBLIC_RPC_URL),
  cacheTime: 0,
});

export function required(value: string | undefined, description: string) {
  if (!value || !isAddress(value) || value === zeroAddress) throw new Error("Configure " + description);
  return getAddress(value);
}
export function config() {
  return {
    registry: required(process.env.NEXT_PUBLIC_REGISTRY_ADDRESS, "Registry"),
    delegation: required(process.env.NEXT_PUBLIC_DELEGATION_ADDRESS, "Delegation"),
    token: required(process.env.NEXT_PUBLIC_PAYMENT_TOKEN_ADDRESS, "payment token"),
    email: required(process.env.NEXT_PUBLIC_EMAIL_VERIFIER_ADDRESS, "email verifier"),
  };
}

export async function signer(primary: Parameters<typeof isEthereumWallet>[0] | null | undefined) {
  if (!primary || !isEthereumWallet(primary)) throw new Error("Connect an Ethereum wallet.");
  const client = await primary.getWalletClient();
  if (
    (await client.getChainId()) !== chain.id ||
    client.account.address.toLowerCase() !== primary.address.toLowerCase()
  )
    throw new Error("Select the enrolled wallet on Arbitrum Sepolia.");
  return client;
}

export async function confirmed(hash: Hex) {
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("Transaction reverted.");
  return hash;
}

export async function context(wallet: Address, seconds = 180) {
  const cfg = config();
  const reg = { address: cfg.registry, abi: registryAbi };
  const [chainId, block, delegation, token, email, nonce, commitment] = await Promise.all([
    reader.getChainId(),
    reader.getBlock(),
    reader.readContract({ ...reg, functionName: "delegation" }),
    reader.readContract({ ...reg, functionName: "token" }),
    reader.readContract({ ...reg, functionName: "emailVerifier" }),
    reader.readContract({ ...reg, functionName: "nextNonce", args: [wallet] }),
    reader.readContract({ ...reg, functionName: "commitmentOf", args: [wallet] }),
  ]);
  if (chainId !== chain.id || delegation !== cfg.delegation || token !== cfg.token || email !== cfg.email)
    throw new Error("Network or contract configuration mismatch.");
  return {
    ...cfg,
    chainId,
    wallet,
    nonce,
    commitment,
    deadline: block.timestamp + BigInt(seconds),
    profile: profileId(cfg.registry, wallet, commitment),
  };
}

export async function installed(wallet: Address, delegation: Address) {
  const code = await reader.getCode({ address: wallet });
  return (
    (code ?? "0x") === (delegation === zeroAddress ? "0x" : "0xef0100" + delegation.slice(2).toLowerCase())
  );
}

export async function setDelegation(primary: Parameters<typeof signer>[0], clear: boolean) {
  const client = await signer(primary);
  const wallet = client.account.address;
  const c = await context(wallet);
  if (!c.commitment) throw new Error("Register first.");
  const target = clear ? zeroAddress : c.delegation;
  if (await installed(wallet, target)) return;
  // Dynamic's general client is a JSON-RPC wrapper. Only request an authorization
  // from a connector that actually exposes a signing account for this wallet.
  if (!primary || !isEthereumWallet(primary)) throw new Error("Connect an Ethereum wallet.");
  const native =
    primary.connector instanceof EthereumWalletConnector
      ? await primary.connector.getWalletClient()
      : undefined;
  if (
    !native?.account.signAuthorization ||
    getAddress(native.account.address) !== getAddress(wallet) ||
    (await native.getChainId()) !== chain.id
  )
    throw new Error(
      "This connector cannot sign EIP-7702. Use the local keystore command in the README, then check again.",
    );
  const authorization = await native.signAuthorization({
    contractAddress: target,
    chainId: chain.id,
    executor: "self",
  });
  await confirmed(
    await native.sendTransaction({ chain, to: wallet, data: "0x", authorizationList: [authorization] }),
  );
  if (!(await installed(wallet, target))) throw new Error("Could not confirm the expected designation.");
}

type Prover = {
  groth16: {
    fullProve: (
      input: ReturnType<typeof witness>,
      wasm: string,
      zkey: string,
    ) => Promise<{ proof: unknown; publicSignals: string[] }>;
  };
};
let prover: Promise<Prover> | undefined;
async function loadProver() {
  if (!prover)
    prover = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/zk/snarkjs.min.js";
      script.onload = () => resolve((window as Window & { snarkjs?: Prover }).snarkjs!);
      script.onerror = () => {
        prover = undefined;
        reject(new Error("Build the proof assets first."));
      };
      document.head.appendChild(script);
    });
  return prover;
}

export type Proof = {
  a: readonly [bigint, bigint];
  b: readonly [readonly [bigint, bigint], readonly [bigint, bigint]];
  c: readonly [bigint, bigint];
  commitment: bigint;
  tag: bigint;
};
export async function prove(
  c: Awaited<ReturnType<typeof context>>,
  pin: string,
  secret: Hex,
  action: "register" | "reset" | "pay",
  payment?: { token: Address; recipient: Address; amount: bigint },
) {
  if (action === "pay") checkCooldown(sessionStorage, Date.now());
  const digest = operationDigest(c, action, payment);
  const snark = await loadProver();
  const result = await snark.groth16.fullProve(
    witness(c.wallet, pin, secret, digest),
    "/zk/pinVerification.wasm",
    "/zk/pinVerification.zkey",
  );
  const proof = toSolidity(result) as unknown as Proof;
  if (action === "pay") {
    const correct = proof.commitment === c.commitment;
    recordPinResult(sessionStorage, correct, Date.now());
    if (!correct) throw new Error("Invalid PIN or device profile.");
  }
  return proof;
}

export async function bindEmail(primary: Parameters<typeof signer>[0], mailbox: string) {
  const wallet = await signer(primary);

  const c = await context(wallet.account.address);
  const { blind } = await loadProfile(c.profile);
  const binding = keccak256(
    encodeAbiParameters(parseAbiParameters("address,bytes32,string"), [
      c.wallet,
      blind,
      normalizeMailbox(mailbox),
    ]),
  );
  return confirmed(
    await wallet.writeContract({
      chain,
      address: c.email,
      abi: emailAbi,
      functionName: "setEmailHash",
      args: [binding],
    }),
  );
}
