"use client";

import { useDynamicContext } from "@dynamic-labs/sdk-react-core";
import { useMemo, useState } from "react";
import { bindEmail } from "@/lib/checkout";
import { useRouter } from "next/navigation";

export default function LinkEmail() {
  const { primaryWallet } = useDynamicContext();
  const walletAddress = primaryWallet?.address;
  const router = useRouter();
  const [email1, setEmail1] = useState("");
  const [email2, setEmail2] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [txHash, setTxHash] = useState("");
  const explorer = "https://arbitrum-sepolia.blockscout.com/tx/";

  const canConfirm = useMemo(() => {
    if (!email1 || !email2) return false;
    if (email1 !== email2) return false;
    return true;
  }, [email1, email2]);

  async function onConfirm() {
    try {
      if (!walletAddress) throw new Error("Connect wallet first");
      if (!canConfirm) return;
      setLoading(true);
      setError("");
      if (!/^[!-~]+@[a-zA-Z0-9.-]+$/.test(email1.trim()))
        throw new Error("Enter an ASCII email address.");
      setTxHash(await bindEmail(primaryWallet, email1));
      setEmail1("");
      setEmail2("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not bind mailbox.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-white to-indigo-50">
      <main className="mx-auto max-w-3xl px-6 py-12">
        <div className="space-y-6">
          <div className="text-center space-y-2">
            <h2 className="text-3xl font-bold text-gray-900">Link email (optional)</h2>
            <p className="text-gray-600">
              Approve a device-blinded mailbox commitment from your wallet. You will need the same
              browser for a PIN reset.
            </p>
          </div>

          <div className="grid gap-4 max-w-md mx-auto">
            <input
              type="email"
              placeholder="you@example.com"
              value={email1}
              onChange={(e) => setEmail1(e.target.value)}
              className="rounded-lg border border-gray-300 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
            <input
              type="email"
              placeholder="repeat email"
              value={email2}
              onChange={(e) => setEmail2(e.target.value)}
              className="rounded-lg border border-gray-300 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>

          {error && <div className="text-center text-sm text-red-600">{error}</div>}
          {txHash && (
            <div className="text-center">
              <a
                href={`${explorer}${txHash}`}
                target="_blank"
                rel="noreferrer"
                className="text-indigo-600 underline"
              >
                View transaction
              </a>
            </div>
          )}

          {txHash ? (
            <div className="flex justify-center">
              <button
                className="rounded-lg bg-indigo-600 px-5 py-3 text-white font-semibold"
                onClick={() => router.push("/dashboard")}
              >
                Finish
              </button>
            </div>
          ) : (
            <div className="flex justify-center gap-3">
              <button
                onClick={() => router.push("/dashboard")}
                className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700"
              >
                Back
              </button>
              <button
                className="rounded-lg bg-indigo-600 px-5 py-3 text-white font-semibold disabled:opacity-50 flex items-center gap-2 justify-center"
                onClick={onConfirm}
                disabled={!canConfirm || loading}
              >
                {loading && (
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-r-transparent" />
                )}
                Confirm
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
