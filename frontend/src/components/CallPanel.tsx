"use client";

import { useEffect, useRef } from "react";
import { formatCallTimer, formatTranscriptTime } from "@/lib/format";
import type { CallState, TranscriptEntry } from "@/types/clinic";

interface CallPanelProps {
  callState: CallState;
  isMuted: boolean;
  elapsedSeconds: number;
  errorMessage: string | null;
  transcript: TranscriptEntry[];
  onStartCall: () => void;
  onEndCall: () => void;
  onToggleMute: () => void;
}

export function CallPanel({
  callState,
  isMuted,
  elapsedSeconds,
  errorMessage,
  transcript,
  onStartCall,
  onEndCall,
  onToggleMute,
}: CallPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcript]);

  const isInCall = callState === "connecting" || callState === "connected";

  return (
    <section
      aria-labelledby="call-panel-heading"
      className="rounded-2xl border border-[#E7E5E4] bg-white p-6 shadow-[0_1px_2px_rgba(20,24,31,0.03)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E7E5E4] pb-5">
        <div>
          <h2
            id="call-panel-heading"
            className="font-heading text-xl font-medium text-[#14181F]"
          >
            Reception Desk
          </h2>
          <p className="mt-0.5 text-sm text-[#64748B]">
            {callState === "connected"
              ? "Voice session active"
              : callState === "connecting"
                ? "Connecting to Meridian Reception…"
                : "Speak directly with the clinic assistant"}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {callState === "connected" && (
            <span className="font-mono text-sm font-medium text-[#0F766E] tabular-nums pr-2">
              {formatCallTimer(elapsedSeconds)}
            </span>
          )}

          {isInCall && (
            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={isMuted}
              className={`rounded-full border px-3.5 py-2 text-sm font-medium transition-colors ${
                isMuted
                  ? "border-[#14181F] bg-[#14181F] text-white"
                  : "border-[#E7E5E4] bg-white text-[#14181F] hover:bg-[#FAFAF8]"
              }`}
            >
              {isMuted ? "Unmute" : "Mute"}
            </button>
          )}

          {isInCall ? (
            <button
              type="button"
              onClick={onEndCall}
              className="rounded-full bg-[#B91C1C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#991B1B]"
            >
              End Call
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartCall}
              className="rounded-full bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
            >
              Start Call
            </button>
          )}
        </div>
      </div>

      {errorMessage && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-red-200 bg-red-50/70 px-4 py-2.5 text-sm text-red-800"
        >
          {errorMessage}
        </div>
      )}

      <div
        ref={scrollRef}
        className="mt-5 h-60 overflow-y-auto pr-1 space-y-3"
        aria-live="polite"
        aria-label="Live call transcript"
      >
        {transcript.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center">
            <p className="max-w-xs text-sm text-[#64748B]">
              Transcript turns appear here in real time during a call.
            </p>
          </div>
        ) : (
          transcript.map((entry) => {
            const isUser = entry.speaker === "user";
            return (
              <div
                key={entry.id}
                className={`flex flex-col ${
                  isUser ? "items-end" : "items-start"
                }`}
              >
                <div className="mb-1 flex items-center gap-2 px-1">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
                    {isUser ? "Caller" : "Reception"}
                  </span>
                  {entry.timestamp && (
                    <span className="font-mono text-[11px] text-[#94A3B8]">
                      {formatTranscriptTime(entry.timestamp)}
                    </span>
                  )}
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    isUser
                      ? "bg-[#0F766E] text-white rounded-br-sm"
                      : "bg-[#FAFAF8] border border-[#E7E5E4] text-[#14181F] rounded-bl-sm"
                  }`}
                >
                  {entry.text}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
