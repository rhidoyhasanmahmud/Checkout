import { NextResponse } from "next/server";
import { createPublicClient, http, isAddress } from "viem";
import { arbitrumSepolia } from "viem/chains";
import { registryAbi } from "@/lib/contracts";

export async function POST(request: Request) {
  try {
    const { walletAddress } = await request.json();
    const registry = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS;
    if (!isAddress(walletAddress) || !registry || !isAddress(registry))
      return NextResponse.json({ error: "Invalid wallet or Registry" }, { status: 400 });
    const client = createPublicClient({
      chain: arbitrumSepolia,
      transport: http(process.env.ARBITRUM_SEPOLIA_RPC_URL),
    });
    const commitment = await client.readContract({
      address: registry,
      abi: registryAbi,
      functionName: "commitmentOf",
      args: [walletAddress],
    });
    return NextResponse.json({ registered: commitment > BigInt(0) });
  } catch {
    return NextResponse.json({ error: "Cannot read Registry" }, { status: 503 });
  }
}
