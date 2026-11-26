"use client";

import { useEffect, useRef } from "react";
import type { CallState } from "@/types/clinic";

interface AudioWaveformProps {
  analyserNode: AnalyserNode | null;
  callState: CallState;
  isMuted: boolean;
}

const BAR_COUNT = 24;

export function AudioWaveform({
  analyserNode,
  callState,
  isMuted,
}: AudioWaveformProps) {
  const barsRef = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    let rafId = 0;
    const dataArray = analyserNode
      ? new Uint8Array(analyserNode.frequencyBinCount)
      : null;

    const render = () => {
      if (callState === "connected" && analyserNode && dataArray && !isMuted) {
        analyserNode.getByteFrequencyData(dataArray);
        for (let i = 0; i < BAR_COUNT; i++) {
          const el = barsRef.current[i];
          if (!el) continue;
          const binIndex = Math.min(
            dataArray.length - 1,
            Math.floor((i / BAR_COUNT) * (dataArray.length * 0.7))
          );
          const norm = dataArray[binIndex] / 255;
          const heightPx = Math.max(6, Math.round(6 + norm * 34));
          el.style.height = `${heightPx}px`;
        }
      } else if (callState === "connecting") {
        const t = performance.now() / 320;
        for (let i = 0; i < BAR_COUNT; i++) {
          const el = barsRef.current[i];
          if (!el) continue;
          const wave = (Math.sin(t + i * 0.45) + 1) * 0.5;
          el.style.height = `${Math.round(6 + wave * 12)}px`;
        }
      } else {
        for (let i = 0; i < BAR_COUNT; i++) {
          const el = barsRef.current[i];
          if (el) el.style.height = "6px";
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [analyserNode, callState, isMuted]);

  return (
    <div
      className="flex h-11 items-center justify-center gap-1"
      aria-hidden="true"
    >
      {Array.from({ length: BAR_COUNT }).map((_, i) => (
        <span
          key={i}
          ref={(el) => {
            barsRef.current[i] = el;
          }}
          className={`w-1 rounded-full transition-[background-color] duration-200 ${
            callState === "connected" && !isMuted
              ? "bg-[#0F766E]"
              : callState === "connecting"
                ? "bg-[#0F766E]/50"
                : "bg-[#E7E5E4]"
          }`}
          style={{ height: "6px" }}
        />
      ))}
    </div>
  );
}
