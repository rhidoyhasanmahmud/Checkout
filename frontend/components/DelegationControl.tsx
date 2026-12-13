"use client";

import { useDynamicContext } from "@dynamic-labs/sdk-react-core";
import { useState } from "react";
import { chain, confirmed, context, setDelegation, signer } from "@/lib/checkout";
import { registryAbi } from "@/lib/contracts";

export function DelegationControl({ onNext }: { onNext?: () => void }) {
  const { primaryWallet } = useDynamicContext();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function change(action: "enable" | "revoke" | "pause" | "resume") {
    if (!primaryWallet) return;
    setPending(true);
    setMessage("Check your wallet.");
    try {
      if (action === "pause" || action === "resume") {
        const client = await signer(primaryWallet);
        const c = await context(client.account.address);
        await confirmed(
          await client.writeContract({
            chain,
            address: c.registry,
            abi: registryAbi,
            functionName: "setPaused",
            args: [action === "pause"],
          }),
        );
      } else {
        await setDelegation(primaryWallet, action === "revoke");
      }
      setMessage("Confirmed on Arbitrum Sepolia.");
      if (action === "enable") onNext?.();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Wallet request failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mx-auto max-w-xl rounded-xl border border-gray-200 bg-white p-5 text-left space-y-3">
      <h2 className="font-semibold">EIP-7702 delegation</h2>
      <p className="text-sm text-gray-600">
        This designation persists until you replace or clear it. Check the implementation address in your
        wallet. Pause first to invalidate pending proofs before clearing it.
      </p>
      <code className="block break-all text-xs">{process.env.NEXT_PUBLIC_DELEGATION_ADDRESS}</code>
      <div className="flex flex-wrap gap-2">
        {(["enable", "pause", "resume", "revoke"] as const).map((action) => (
          <button
            key={action}
            disabled={pending || !primaryWallet}
            onClick={() => change(action)}
            className="capitalize rounded-lg bg-indigo-600 text-white px-4 py-2 disabled:opacity-50"
          >
            {action === "enable" ? "Enable or check" : action}
          </button>
        ))}
      </div>
      {onNext && (
        <button className="underline text-sm" onClick={onNext} disabled={pending}>
          Set up later
        </button>
      )}
      <p role="status" className="text-sm break-words">
        {message}
      </p>
    </section>
  );
}
