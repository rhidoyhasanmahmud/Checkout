"use client";

import dynamic from "next/dynamic";
import { useDynamicContext } from "@dynamic-labs/sdk-react-core";
import { useState } from "react";
import { DelegationControl } from "@/components/DelegationControl";
import { chain, confirmed, context, prove, signer } from "@/lib/checkout";
import { registryAbi } from "@/lib/contracts";
import { newProfile, profileId, storeProfile } from "@/lib/device";
import Link from "next/link";

const FaceCapture = dynamic(() => import("@/components/face/FaceCapture").then((m) => m.FaceCapture), {
  ssr: false,
});

export default function RegisterPage() {
  const { primaryWallet } = useDynamicContext();
  const walletAddress = primaryWallet?.address; // checksummed by Dynamic
  const [step, setStep] = useState<number>(1);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [message, setMessage] = useState<string>("");
  const [pin, setPin] = useState<string>("");
  const [confirmPin, setConfirmPin] = useState<string>("");

  const [capture, setCapture] = useState<{ wallet: string; embedding: number[] } | null>(null);
  function handleCaptured({ embedding }: { embedding: number[] }) {
    if (!walletAddress) return setMessage("Connect a wallet first.");
    setCapture({ wallet: walletAddress, embedding });
    setMessage("");
    setStep(2);
  }

  async function register() {
    setSubmitting(true);
    try {
      const client = await signer(primaryWallet);
      if (!capture || capture.wallet.toLowerCase() !== client.account.address.toLowerCase())
        throw new Error("Wallet changed. Start again.");
      const c = await context(client.account.address, 720);
      if (c.commitment) throw new Error("Wallet already registered.");
      setMessage("Generating proof in this browser…");
      const profile = newProfile(capture.embedding);
      const proof = await prove(c, pin, profile.secret, "register");
      // Stage under the commitment before sending. A failed transaction never
      // displaces the active record, which is selected by on-chain state.
      await storeProfile(profileId(c.registry, c.wallet, proof.commitment), profile);
      setMessage("Approve registration in your wallet.");
      await confirmed(
        await client.writeContract({
          chain,
          address: c.registry,
          abi: registryAbi,
          functionName: "register",
          args: [proof, c.deadline],
        }),
      );
      setPin("");
      setConfirmPin("");
      setCapture(null);
      setMessage("");
      setStep(5);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleBack() {
    if (submitting) return;
    setMessage("");
    setStep((s) => Math.max(1, s - 1));
  }

  function handleNext() {
    if (submitting) return;
    setMessage("");
    if (step === 2) {
      const normalized = pin.trim();
      if (normalized.length !== 6 || /\D/.test(normalized)) {
        setMessage("Enter a 6-digit PIN.");
        return;
      }
      setStep(3);
      return;
    }
    if (step === 3) {
      const normalized = confirmPin.trim();
      if (normalized.length !== 6 || /\D/.test(normalized)) {
        setMessage("Confirm with a 6-digit PIN.");
        return;
      }
      if (normalized !== pin) {
        setMessage("PINs do not match.");
        return;
      }
      setStep(4);
      return;
    }
  }
  return (
    <div className="min-h-screen bg-gradient-to-br from-white to-indigo-50">
      <main className="mx-auto max-w-4xl px-6 py-12">
        <div className="flex flex-col items-center gap-8">
          <div className="text-center space-y-2">
            <h2 className="text-3xl font-bold text-gray-900">Register</h2>
            <p className="text-gray-600">Capture your face and set up your account</p>
          </div>

          {/* Stepper with colored circles and connectors */}
          {(() => {
            const stepsLabels = ["Face", "PIN", "Confirm", "Register", "Delegate", "Email"];
            return (
              <div className="flex w-full items-center justify-center gap-4 text-sm">
                {stepsLabels.map((label, idx) => {
                  const circleActive = idx < step; // 1-based step
                  const connectorActive = idx < step - 1; // connectors behind current step
                  return (
                    <div key={label} className="flex items-center gap-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-6 w-6 rounded-full grid place-items-center text-xs ${
                            circleActive ? "bg-indigo-600 text-white" : "bg-gray-200 text-gray-700"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className={circleActive ? "text-gray-900" : "text-gray-500"}>{label}</span>
                      </div>
                      {idx < stepsLabels.length - 1 && (
                        <div
                          className={`h-0.5 w-10 ${connectorActive ? "bg-indigo-600" : "bg-gray-300"}`}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}

          <div className="mt-4">
            {step === 1 ? (
              <FaceCapture onCaptured={handleCaptured} />
            ) : step === 2 ? (
              <div className="w-full max-w-sm mx-auto">
                <label className="block text-sm font-medium text-gray-700">Set a PIN (6 digits)</label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  maxLength={6}
                  className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  placeholder="••••••"
                />
              </div>
            ) : step === 3 ? (
              <div className="w-full max-w-sm mx-auto">
                <label className="block text-sm font-medium text-gray-700">Confirm your PIN</label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  maxLength={6}
                  className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  placeholder="••••••"
                />
              </div>
            ) : step === 4 ? (
              <div className="max-w-sm space-y-4">
                <p>
                  Keep this browser profile. It stores your encrypted face template and random device
                  secret. Clearing it disables checkout and PIN reset on this device.
                </p>
                <button
                  className="rounded-lg bg-indigo-600 text-white px-5 py-3"
                  disabled={submitting}
                  onClick={register}
                >
                  Register with wallet
                </button>
                <button className="ml-3 underline" disabled={submitting} onClick={handleBack}>
                  Back
                </button>
              </div>
            ) : step === 5 ? (
              <DelegationControl onNext={() => setStep(6)} />
            ) : (
              <div className="w-full max-w-sm mx-auto text-center space-y-4">
                <h3 className="text-xl font-semibold text-gray-900">Link email (optional)</h3>
                <p className="text-gray-600">Link an email for PIN reset on this device.</p>
                <div className="flex justify-center gap-3">
                  <Link
                    href="/dashboard"
                    className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700"
                  >
                    Skip
                  </Link>
                  <Link
                    href="/link-email"
                    className="rounded-lg bg-indigo-600 px-5 py-3 text-white font-semibold"
                  >
                    Go there
                  </Link>
                </div>
              </div>
            )}
          </div>

          <div className="w-full max-w-md">
            <div className="mt-2 text-center text-sm text-gray-600 min-h-5">{message}</div>
          </div>
          {step !== 4 && step !== 5 && step !== 6 && (
            <div className="flex gap-3">
              <button
                onClick={handleBack}
                disabled={step === 1 || submitting}
                className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 disabled:opacity-50"
              >
                Back
              </button>
              <button
                onClick={handleNext}
                disabled={step === 1 || submitting}
                className="rounded-lg bg-indigo-600 px-5 py-2 text-white font-semibold disabled:opacity-50"
              >
                {step === 1
                  ? "Awaiting face..."
                  : step === 2
                    ? "Set PIN"
                    : step === 3
                      ? "Confirm PIN"
                      : "Next"}
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
