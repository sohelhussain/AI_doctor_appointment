"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AudioWaveform } from "@/components/AudioWaveform";
import { sendChatMessage } from "@/lib/api";
import { formatCallTimer, formatTranscriptTime } from "@/lib/format";
import type { CallState, TranscriptEntry } from "@/types/clinic";

interface CallPanelProps {
  callState: CallState;
  isMuted: boolean;
  elapsedSeconds: number;
  errorMessage: string | null;
  sseError?: string | null;
  analyserNode?: AnalyserNode | null;
  transcript: TranscriptEntry[];
  onStartCall: () => void;
  onEndCall: () => void;
  onToggleMute: () => void;
}

function getDisplayError(
  errorMessage: string | null,
  chatError: string | null,
  sseError?: string | null
): string | null {
  if (errorMessage) {
    const lower = errorMessage.toLowerCase();
    if (lower.includes("blocked") || lower.includes("permission")) {
      return "Microphone is blocked. Allow access in your browser settings.";
    }
    return errorMessage;
  }
  return chatError ?? sseError ?? null;
}

export function CallPanel({
  callState,
  isMuted,
  elapsedSeconds,
  errorMessage,
  sseError = null,
  analyserNode = null,
  transcript,
  onStartCall,
  onEndCall,
  onToggleMute,
}: CallPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const handleSendText = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setChatError(null);
    setDraft("");
    setSending(true);
    try {
      await sendChatMessage(text);
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : "Failed to send message."
      );
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcript]);

  const isInCall = callState === "connecting" || callState === "connected";
  const bannerError = getDisplayError(errorMessage, chatError, sseError);

  return (
    <section
      aria-labelledby="call-panel-heading"
      className="glass-panel flex h-full min-h-0 flex-1 flex-col rounded-[28px] p-6 sm:p-8"
    >
      <div className="flex flex-col items-center text-center">
        <h2
          id="call-panel-heading"
          className="font-heading text-2xl font-normal text-[#26222E] sm:text-[28px]"
        >
          How can we help today?
        </h2>

        <div className="mt-6">
          <AudioWaveform
            analyserNode={analyserNode}
            callState={callState}
            isMuted={isMuted}
            size="lg"
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {isInCall ? (
            <>
              <span
                className="px-2 text-sm font-medium text-[#4D465A] tabular-nums"
                aria-live="polite"
              >
                {callState === "connecting"
                  ? "Connecting"
                  : formatCallTimer(elapsedSeconds)}
              </span>

              <button
                type="button"
                onClick={onToggleMute}
                aria-pressed={isMuted}
                className={`min-h-[44px] rounded-full border px-5 text-sm font-medium transition-colors ${
                  isMuted
                    ? "border-[#26222E] bg-[#26222E] text-white"
                    : "border-white/60 bg-white/70 text-[#26222E] hover:bg-white/90"
                }`}
              >
                {isMuted ? "Unmute" : "Mute"}
              </button>

              <button
                type="button"
                onClick={onEndCall}
                className="min-h-[44px] rounded-full bg-[#D9534F] px-6 text-sm font-medium text-white transition-colors hover:bg-[#C64541]"
              >
                End call
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onStartCall}
              className="min-h-[44px] rounded-full bg-[#3A86F5] px-6 text-sm font-medium text-white transition-colors hover:bg-[#2B75E4]"
            >
              Start call
            </button>
          )}
        </div>
      </div>

      {bannerError && (
        <div
          role="alert"
          className="mt-5 rounded-[14px] border border-[#D9534F]/30 bg-[#D9534F]/10 px-4 py-2.5 text-sm text-[#992B28]"
        >
          {bannerError}
        </div>
      )}

      <div
        ref={scrollRef}
        className="mt-6 min-h-48 flex-1 space-y-3 overflow-y-auto pr-1"
        aria-live="polite"
        aria-label="Live call transcript"
      >
        {transcript.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center">
            <p className="max-w-xs text-sm text-[#4D465A]">
              Live transcript appears here.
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
                  <span className="text-xs font-medium text-[#4D465A]">
                    {isUser ? "You" : "Reception"}
                  </span>
                  {entry.timestamp && (
                    <span className="text-xs text-[#4D465A]/80 tabular-nums">
                      {formatTranscriptTime(entry.timestamp)}
                    </span>
                  )}
                </div>
                <div
                  className={`max-w-[65ch] rounded-[14px] px-4 py-2.5 text-sm leading-relaxed ${
                    isUser
                      ? "bg-[#3A86F5] text-white"
                      : "bg-white/75 text-[#26222E]"
                  }`}
                >
                  {entry.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      <form
        onSubmit={handleSendText}
        className="mt-4 flex items-center gap-2 border-t border-white/50 pt-4"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type a message"
          aria-label="Message reception"
          className="min-h-[44px] flex-1 rounded-full border border-white/60 bg-white/80 px-4 text-sm text-[#26222E] placeholder:text-[#4D465A]/70 outline-none focus:border-[#3A86F5]"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          className="min-h-[44px] rounded-full bg-[#3A86F5] px-5 text-sm font-medium text-white transition-colors hover:bg-[#2B75E4] disabled:bg-[#8A7F9B]/35 disabled:text-[#26222E]/70"
        >
          Send
        </button>
      </form>
    </section>
  );
}
