"use client";

import { DynamicWidget, useDynamicContext } from "@dynamic-labs/sdk-react-core";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const { primaryWallet } = useDynamicContext();
  const isConnected = !!primaryWallet;
  const router = useRouter();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!isConnected) return;
    const controller = new AbortController();
    fetch("/api/status/wallet", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ walletAddress: primaryWallet?.address }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Registry unavailable.");
        const { registered } = await response.json();
        if (!controller.signal.aborted) router.push(registered ? "/dashboard" : "/register");
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Check Registry configuration and reconnect.");
      });
    return () => controller.abort();
  }, [isConnected, router, primaryWallet?.address]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-white to-indigo-50 px-4">
      <main className="flex w-full max-w-xl flex-col items-center gap-8 rounded-2xl border border-gray-100 bg-white/90 p-10 shadow-lg backdrop-blur">
        <div className="text-center space-y-2">
          <h1 className="text-4xl font-bold tracking-tight text-gray-900">Checkout</h1>
          <p className="text-gray-600">Login or sign up to start.</p>
        </div>

        <div className="w-full flex items-center justify-center">
          <div className="scale-110 sm:scale-125">
            <DynamicWidget variant="modal" buttonClassName="!px-6 !py-3 !text-base !rounded-xl" />
          </div>
        </div>

        <p className="text-xs text-gray-500">
          {error || "Arbitrum Sepolia research demo. Use a disposable test wallet."}
        </p>
      </main>
    </div>
  );
}
