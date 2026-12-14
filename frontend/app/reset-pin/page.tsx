"use client";

import Link from "next/link";
import { useState } from "react";
import { useDynamicContext } from "@dynamic-labs/sdk-react-core";
import { getAddress, zeroHash, type Hex } from "viem";
import { chain, confirmed, context, prove, reader, signer, type Proof } from "@/lib/checkout";
import { emailAbi, proverAbi, registryAbi } from "@/lib/contracts";
import { deleteProfile, loadProfile, newProfile, profileId, storeProfile } from "@/lib/device";

type Session = {
  binding: Hex;
  c: Awaited<ReturnType<typeof context>>;
  replacement: ReturnType<typeof newProfile>;
  proof: Proof;
  challenge: Hex;
};

export default function ResetPinPage() {
  const { primaryWallet } = useDynamicContext();
  const [pin, setPin] = useState("");
  const [repeat, setRepeat] = useState("");
  const [session, setSession] = useState<Session>();
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [status, setStatus] = useState("");

  async function prepare() {
    setBusy(true);
    setStatus("Preparing the replacement proof on this device…");
    try {
      const client = await signer(primaryWallet);
      const c = await context(client.account.address, 840);
      const profile = await loadProfile(c.profile);
      const binding = await reader.readContract({
        address: c.email,
        abi: emailAbi,
        functionName: "walletToEmailHash",
        args: [c.wallet],
      });
      if (binding === zeroHash) throw new Error("Link your email before resetting the PIN.");
      const replacement = newProfile(profile.embedding, profile.blind);
      const proof = await prove(c, pin, replacement.secret, "reset");
      const challenge = await reader.readContract({
        address: c.registry,
        abi: registryAbi,
        functionName: "recoveryChallenge",
        args: [c.wallet, proof.commitment, c.deadline],
      });
      setSession({ c, replacement, proof, challenge, binding });
      setStatus("");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not prepare reset.");
    } finally {
      setPin("");
      setRepeat("");
      setBusy(false);
    }
  }

  async function finish() {
    if (!session || !file || busy) return;
    setBusy(true);
    const { c, challenge, proof, replacement } = session;
    const email = { address: c.email, abi: emailAbi };
    const reg = { address: c.registry, abi: registryAbi };
    try {
      const client = await signer(primaryWallet);
      if (getAddress(client.account.address) !== getAddress(c.wallet)) throw new Error("Wallet changed.");
      const stillCurrent = async () => {
        const actual = await reader.readContract({
          ...reg,
          functionName: "recoveryChallenge",
          args: [c.wallet, proof.commitment, c.deadline],
        });
        if (actual !== challenge || (await reader.getBlock()).timestamp >= c.deadline)
          throw new Error("Session expired.");
      };
      await stillCurrent();
      if (!(await reader.readContract({ ...email, functionName: "approved", args: [c.wallet, challenge] }))) {
        setStatus("Requesting a DKIM proof…");
        const url = process.env.NEXT_PUBLIC_VLAYER_PROVER_URL;
        const dnsResolverUrl = process.env.NEXT_PUBLIC_VLAYER_DNS_URL;
        if (!url || !dnsResolverUrl || file.size > 512000)
          throw new Error("Check prover configuration or message size.");
        const { preverifyEmail, createVlayerClient } = await import("@vlayer/sdk");
        const raw = await preverifyEmail({ mimeEmail: await file.text(), dnsResolverUrl });
        const prover = await reader.readContract({ ...email, functionName: "prover" });
        const vlayer = createVlayerClient({ url });
        const hash = await vlayer.prove({
          address: prover,
          proverAbi,
          functionName: "main",
          chainId: chain.id,
          args: [raw, c.wallet, challenge, replacement.blind],
        });
        const evidence = await vlayer.waitForProvingResult({
          hash,
          numberOfRetries: 120,
          sleepDuration: 3000,
        });
        if (
          evidence[0].seal.mode !== 0 ||
          getAddress(evidence[1]) !== getAddress(c.wallet) ||
          evidence[2] !== session.binding ||
          evidence[3] !== challenge
        )
          throw new Error("Invalid evidence.");
        await stillCurrent();
        setStatus("Approve verification in your wallet.");
        await confirmed(
          await client.writeContract({ ...email, chain, functionName: "verify", args: evidence }),
        );
      }
      await stillCurrent();
      setStatus("Approve the new PIN commitment in your wallet.");
      await storeProfile(profileId(c.registry, c.wallet, proof.commitment), replacement);
      await confirmed(
        await client.writeContract({
          ...reg,
          chain,
          functionName: "recover",
          args: [proof, c.deadline],
        }),
      );
      setDone(true);
      setSession(undefined);
      setFile(undefined);
      setStatus("PIN updated.");
      await deleteProfile(c.profile).catch(() =>
        setStatus("PIN updated. The old encrypted profile remains on this device."),
      );
    } catch {
      // SDK errors can include private email content or prover calldata.
      setStatus(
        "Reset unconfirmed. Check the wallet, service configuration, signed message and expiry. Restart if the session changed.",
      );
    } finally {
      setBusy(false);
    }
  }

  const field = "w-full rounded-lg border p-3";
  const btn = "rounded-lg bg-indigo-600 px-4 py-3 text-white disabled:opacity-50";
  return (
    <main className="mx-auto max-w-lg space-y-5 p-6 text-gray-900 bg-white">
      <h1 className="text-2xl font-semibold">Reset a forgotten PIN</h1>
      <p>
        Keep this page open. This requires your enrolled browser, original wallet and linked email. It cannot
        recover a private key.
      </p>
      {!done && !session && (
        <>
          <label className="block">
            New six-digit PIN
            <input
              className={field}
              type="password"
              autoComplete="off"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
            />
          </label>
          <label className="block">
            Repeat PIN
            <input
              className={field}
              type="password"
              autoComplete="off"
              inputMode="numeric"
              maxLength={6}
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
            />
          </label>
          <button
            className={btn}
            onClick={prepare}
            disabled={busy || !/^[0-9]{6}$/.test(pin) || repeat !== pin}
          >
            Create reset request
          </button>
        </>
      )}
      {session && (
        <>
          <p>
            From the linked account, send a plain-text email to yourself. Copy this exact line into both the
            subject and body. Remove automatic footers. Download the original .eml file. Use a test provider
            that signs the From and Subject headers and the complete body with an aligned RSA-SHA256 DKIM
            signature.
          </p>
          <code className="block break-all rounded-lg bg-gray-100 p-3">
            Checkout reset {session.challenge}
          </code>
          <button
            className="underline"
            onClick={() => navigator.clipboard.writeText("Checkout reset " + session.challenge)}
          >
            Copy line
          </button>
          <p>
            Expires at {new Date(Number(session.c.deadline) * 1000).toLocaleTimeString()}. A payment or email
            change cancels it.
          </p>
          <input type="file" accept=".eml,message/rfc822" onChange={(e) => setFile(e.target.files?.[0])} />
          <p className="text-sm">
            The configured prover receives the message and email blinding value. Use only a test mailbox. Only
            submit a message created for this request.
          </p>
          <button className={btn} disabled={busy || !file} onClick={finish}>
            Submit email and reset
          </button>
          <button
            className="ml-4 underline"
            disabled={busy}
            onClick={() => {
              setSession(undefined);
              setFile(undefined);
              setStatus("");
            }}
          >
            Start over
          </button>
        </>
      )}
      <p role="status">{status}</p>
      <Link className="underline" href="/dashboard">
        Dashboard
      </Link>
    </main>
  );
}
