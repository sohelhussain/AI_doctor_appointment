"use client";

import { useEffect, useRef, useState } from "react";
import type { CallState } from "@/types/clinic";

interface AudioWaveformProps {
  analyserNode: AnalyserNode | null;
  callState: CallState;
  isMuted: boolean;
  size?: "md" | "lg";
}

const BAR_COUNT = 11;

export function AudioWaveform({
  analyserNode,
  callState,
  isMuted,
  size = "md",
}: AudioWaveformProps) {
  const glowRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const barsRef = useRef<(HTMLSpanElement | null)[]>([]);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const resetVisuals = (barScale: number) => {
      if (glowRef.current) {
        glowRef.current.style.transform = "scale(1)";
        glowRef.current.style.opacity =
          callState === "connected" && !isMuted ? "0.55" : "0.2";
      }
      if (ringRef.current) {
        ringRef.current.style.transform = "scale(1)";
        ringRef.current.style.opacity =
          callState === "connected" && !isMuted ? "0.7" : "0.35";
      }
      for (let i = 0; i < BAR_COUNT; i++) {
        const el = barsRef.current[i];
        if (el) el.style.transform = `scaleY(${barScale})`;
      }
    };

    if (prefersReducedMotion) {
      resetVisuals(callState === "connected" && !isMuted ? 0.55 : 0.22);
      return;
    }

    const isReactive = callState === "connected" && !isMuted;
    const isConnecting = callState === "connecting";

    if (!isReactive && !isConnecting) {
      resetVisuals(0.22);
      return;
    }

    let rafId = 0;
    let smoothedLevel = 0;
    const dataArray = analyserNode
      ? new Uint8Array(analyserNode.frequencyBinCount)
      : null;

    const render = () => {
      const now = performance.now();

      if (isReactive && analyserNode && dataArray) {
        analyserNode.getByteFrequencyData(dataArray);
        let sum = 0;
        const sampleCount = Math.max(1, Math.floor(dataArray.length * 0.5));
        for (let i = 0; i < sampleCount; i++) {
          sum += dataArray[i];
        }
        const avg = sum / (sampleCount * 255);
        smoothedLevel += (avg - smoothedLevel) * 0.22;

        if (glowRef.current) {
          const glowScale = 1 + smoothedLevel * 0.34;
          glowRef.current.style.transform = `scale(${glowScale.toFixed(3)})`;
          glowRef.current.style.opacity = (0.35 + smoothedLevel * 0.55).toFixed(
            3
          );
        }
        if (ringRef.current) {
          const ringScale = 1 + smoothedLevel * 0.18;
          ringRef.current.style.transform = `scale(${ringScale.toFixed(3)})`;
          ringRef.current.style.opacity = (0.45 + smoothedLevel * 0.5).toFixed(
            3
          );
        }

        for (let i = 0; i < BAR_COUNT; i++) {
          const el = barsRef.current[i];
          if (!el) continue;
          const binIndex = Math.min(
            dataArray.length - 1,
            Math.floor((i / BAR_COUNT) * (dataArray.length * 0.65))
          );
          const norm = dataArray[binIndex] / 255;
          const scaleY = Math.max(0.22, Math.min(1, 0.22 + norm * 0.78));
          el.style.transform = `scaleY(${scaleY.toFixed(3)})`;
        }
      } else if (isReactive) {
        // Gentle ambient wave when connected without an active analyser node
        const t = now / 420;
        const pulse = (Math.sin(t) + 1) * 0.5;
        if (glowRef.current) {
          glowRef.current.style.transform = `scale(${(1 + pulse * 0.1).toFixed(3)})`;
          glowRef.current.style.opacity = (0.35 + pulse * 0.2).toFixed(3);
        }
        if (ringRef.current) {
          ringRef.current.style.transform = `scale(${(1 + pulse * 0.06).toFixed(3)})`;
          ringRef.current.style.opacity = (0.45 + pulse * 0.2).toFixed(3);
        }
        for (let i = 0; i < BAR_COUNT; i++) {
          const el = barsRef.current[i];
          if (!el) continue;
          const wave = (Math.sin(t * 1.4 + i * 0.55) + 1) * 0.5;
          el.style.transform = `scaleY(${(0.25 + wave * 0.35).toFixed(3)})`;
        }
      } else if (isConnecting) {
        const t = now / 550;
        const pulse = (Math.sin(t) + 1) * 0.5;
        if (glowRef.current) {
          glowRef.current.style.transform = `scale(${(1 + pulse * 0.14).toFixed(3)})`;
          glowRef.current.style.opacity = (0.25 + pulse * 0.25).toFixed(3);
        }
        if (ringRef.current) {
          ringRef.current.style.transform = `scale(${(1 + pulse * 0.08).toFixed(3)})`;
          ringRef.current.style.opacity = (0.35 + pulse * 0.3).toFixed(3);
        }
        for (let i = 0; i < BAR_COUNT; i++) {
          const el = barsRef.current[i];
          if (!el) continue;
          const wave = (Math.sin(t * 1.3 + i * 0.5) + 1) * 0.5;
          el.style.transform = `scaleY(${(0.22 + wave * 0.32).toFixed(3)})`;
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [analyserNode, callState, isMuted, prefersReducedMotion]);

  const isDimmed = isMuted && (callState === "connected" || callState === "connecting");
  const isActive = callState === "connected" && !isMuted;
  const isConnecting = callState === "connecting";

  const sizeClasses =
    size === "lg" ? "h-32 w-32 sm:h-36 sm:w-36" : "h-24 w-24";

  const barHeightClass = size === "lg" ? "h-9" : "h-7";

  const statusLabel =
    callState === "connecting"
      ? "Connecting voice call"
      : callState === "connected" && isMuted
        ? "Microphone muted"
        : callState === "connected"
          ? "Voice call active"
          : callState === "ended"
            ? "Call ended"
            : "Voice assistant ready";

  return (
    <div
      className={`relative mx-auto flex items-center justify-center rounded-full select-none ${sizeClasses} ${
        isDimmed ? "opacity-60" : "opacity-100"
      } transition-opacity duration-300`}
      role="img"
      aria-label={statusLabel}
    >
      {/* Expanding radial glow */}
      <div
        ref={glowRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-full blur-xl transition-colors duration-300 ${
          isActive
            ? "bg-[#3A86F5]/30"
            : isConnecting
              ? "bg-[#3A86F5]/20"
              : "bg-[#3A86F5]/10"
        }`}
      />

      {/* Reactive concentric ring */}
      <div
        ref={ringRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-1.5 rounded-full border transition-colors duration-300 ${
          isActive
            ? "border-[#3A86F5]/45"
            : isConnecting
              ? "border-[#3A86F5]/30"
              : "border-white/50"
        }`}
      />

      {/* Frosted circular orb */}
      <div className="relative flex h-[76%] w-[76%] items-center justify-center gap-1 rounded-full border border-white/75 bg-white/65 backdrop-blur-md shadow-[inset_0_1px_1px_rgba(255,255,255,0.85),0_8px_24px_rgba(38,34,46,0.08)]">
        {Array.from({ length: BAR_COUNT }).map((_, i) => (
          <span
            key={i}
            ref={(el) => {
              barsRef.current[i] = el;
            }}
            aria-hidden="true"
            className={`w-1 origin-center rounded-full transition-colors duration-200 ${barHeightClass} ${
              isActive
                ? "bg-[#3A86F5]"
                : isConnecting
                  ? "bg-[#3A86F5]/60"
                  : "bg-[#4D465A]/30"
            }`}
            style={{ transform: "scaleY(0.22)" }}
          />
        ))}
      </div>
    </div>
  );
}
