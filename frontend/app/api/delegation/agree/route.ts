import { NextResponse } from "next/server";
import {
  createPublicClient,
  createWalletClient,
  decodeFunctionData,
  encodeFunctionData,
  getAddress,
  http,
  isAddress,
  isHex,
  parseEventLogs,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arbitrumSepolia as chain } from "viem/chains";
import { delegationAbi, registryAbi } from "@/lib/contracts";

// The only sponsored operation. Restrict both the EOA designation and transfer.
// Run on an isolated test network behind access and spending limits.
export async function POST(request: Request) {
  const rpc = process.env.ARBITRUM_SEPOLIA_RPC_URL;
  const key = process.env.RELAYER_PRIVATE_KEY;
  const registry = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS;
  const delegate = process.env.NEXT_PUBLIC_DELEGATION_ADDRESS;
  const merchant = process.env.NEXT_PUBLIC_MERCHANT_ADDRESS;
  const token = process.env.NEXT_PUBLIC_PAYMENT_TOKEN_ADDRESS;
  const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
  if (!rpc || !key || !registry || !delegate || !merchant || !token)
    return fail("Relay unavailable", 503);
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      return fail("JSON required");
    const text = await request.text();
    if (text.length > 2048) return fail("Payload too large", 413);
    const { wallet, data } = JSON.parse(text);
    // A selector plus ten proof words and five payment words.
    const hexLength = 2 + 2 * (4 + 15 * 32);
    if (!isAddress(wallet) || !isHex(data) || data.length !== hexLength) return fail("Invalid payment");
    const { args, functionName } = decodeFunctionData({ abi: delegationAbi, data });
    const [, payment] = args;
    if (
      functionName !== "agree" ||
      payment.token !== getAddress(token) ||
      payment.recipient !== getAddress(merchant) ||
      payment.amount === BigInt(0) ||
      encodeFunctionData({ abi: delegationAbi, functionName, args }) !== data
    )
      return fail("Invalid payment");

    const client = createPublicClient({ chain, transport: http(rpc) });
    const reg = { address: getAddress(registry), abi: registryAbi };
    if (
      (await client.getChainId()) !== chain.id ||
      (await client.readContract({ ...reg, functionName: "delegation" })) !== getAddress(delegate) ||
      (await client.getCode({ address: wallet })) !== "0xef0100" + delegate.slice(2).toLowerCase()
    )
      return fail("Unexpected delegation");
    const account = privateKeyToAccount(key as Hex);
    const relay = createWalletClient({ chain, account, transport: http(rpc) });
    const operation = { address: wallet, abi: delegationAbi, functionName, args } as const;
    await client.simulateContract({ ...operation, account });
    const hash = await relay.writeContract({ ...operation, gas: BigInt(400000) });
    const receipt = await client.waitForTransactionReceipt({ hash });
    const paid = parseEventLogs({ abi: delegationAbi, eventName: "Paid", logs: receipt.logs }).some(
      (e) =>
        getAddress(e.address) === getAddress(wallet) &&
        e.args.nonce === payment.nonce &&
        e.args.recipient === payment.recipient &&
        e.args.token === payment.token &&
        e.args.amount === payment.amount,
    );
    if (receipt.status !== "success" || !paid) return fail("Payment did not settle", 409);
    return NextResponse.json({ hash });
  } catch {
    return fail("Could not confirm payment. Check the account before retrying.", 422);
  }
}
