"use client";

import { useEffect, useRef, useState } from "react";
import { eligible } from "@/lib/match.mjs";

type Props = { onCaptured: (args: { embedding: number[] }) => void; samples?: number };

export function FaceCapture({ onCaptured, samples = 16 }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const camera = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  function stop() {
    camera.current?.getTracks().forEach((track) => track.stop());
    camera.current = null;
  }
  useEffect(() => () => stop(), []);

  async function scan() {
    if (busy) return;
    setBusy(true);
    setStatus("Loading local face models…");
    try {
      const browserModule = "/human/human.esm.js";
      const { Human } = await import(/* webpackIgnore: true */ browserModule);
      const human = new Human({
        modelBasePath: "/human/",
        cacheSensitivity: 0,
        face: {
          enabled: true,
          detector: { enabled: true, rotation: true, maxDetected: 2 },
          description: { enabled: true },
          antispoof: { enabled: true, skipFrames: 0, skipTime: 0 },
          liveness: { enabled: true, skipFrames: 0, skipTime: 0 },
          iris: { enabled: false },
          emotion: { enabled: false },
        },
        body: { enabled: false },
        hand: { enabled: false },
        object: { enabled: false },
        gesture: { enabled: false },
      });
      await human.load();
      if (!video.current) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      if (!video.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      camera.current = stream;
      video.current.srcObject = stream;
      await video.current.play();
      const frames: number[][] = [];
      for (let i = 0; i < samples * 10 && frames.length < samples; i++) {
        if (!video.current) return;
        const { face } = await human.detect(video.current);
        if (
          face?.length === 1 &&
          eligible(face[0]) &&
          (!frames.length || frames[0].length === face[0].embedding.length)
        ) {
          frames.push(Array.from(face[0].embedding));
        }
        setStatus("Accepted " + frames.length + " of " + samples + " frames");
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      if (!video.current) return;
      if (frames.length < samples)
        throw new Error("Insufficient live frames. Adjust the lighting and try again.");
      const mean = frames[0].map((_, i) => frames.reduce((sum, f) => sum + f[i], 0) / frames.length);
      const norm = Math.hypot(...mean);
      if (!Number.isFinite(norm) || !norm) throw new Error("Invalid embedding.");
      onCaptured({ embedding: mean.map((x) => x / norm) });
      setStatus("");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Camera unavailable.");
    } finally {
      stop();
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto flex max-w-sm flex-col items-center gap-3">
      <video ref={video} playsInline muted className="h-52 w-52 rounded-full bg-gray-100 object-cover" />
      <p className="text-sm text-gray-600">
        Your camera runs during the scan. Matching uses this browser’s encrypted template. A face match
        alone cannot approve a payment.
      </p>
      <p className="text-sm" role="status">
        {status}
      </p>
      <button
        className="bg-indigo-600 text-white rounded-lg px-4 py-2 disabled:opacity-50"
        disabled={busy}
        onClick={scan}
      >
        {busy ? "Scanning…" : "Start scan"}
      </button>
    </section>
  );
}
