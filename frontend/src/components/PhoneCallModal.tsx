"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AudioWaveform } from "@/components/AudioWaveform";
import { sendChatMessage } from "@/lib/api";
import {
  formatCallTimer,
  formatDateLabel,
  formatSlotTime,
  formatTranscriptTime,
} from "@/lib/format";
import type { Appointment, CallState, TranscriptEntry } from "@/types/clinic";

interface PhoneCallModalProps {
  isOpen: boolean;
  callState: CallState;
  isMuted: boolean;
  elapsedSeconds: number;
  errorMessage: string | null;
  analyserNode: AnalyserNode | null;
  transcript: TranscriptEntry[];
  lastBookedAppointment: Appointment | null;
  onClose: () => void;
  onStartCall: () => void;
  onEndCall: () => void;
  onToggleMute: () => void;
}

function getModalError(
  errorMessage: string | null,
  chatError: string | null
): string | null {
  if (errorMessage) {
    const lower = errorMessage.toLowerCase();
    if (lower.includes("blocked") || lower.includes("permission")) {
      return "Microphone is blocked. Allow access in your browser settings.";
    }
    return errorMessage;
  }
  return chatError;
}

export function PhoneCallModal({
  isOpen,
  callState,
  isMuted,
  elapsedSeconds,
  errorMessage,
  analyserNode,
  transcript,
  lastBookedAppointment,
  onClose,
  onStartCall,
  onEndCall,
  onToggleMute,
}: PhoneCallModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const pressedOutsideRef = useRef(false);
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
      await sendChatMessage(text, "phone-modal-session");
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : "Failed to send message."
      );
    } finally {
      setSending(false);
    }
  };

  const handleClose = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
    onClose();
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Native close event (Esc key, back gesture, or light dismiss)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const onNativeClose = () => {
      dialog.returnValue = "";
      onClose();
    };

    dialog.addEventListener("close", onNativeClose);
    return () => dialog.removeEventListener("close", onNativeClose);
  }, [onClose]);

  // Light-dismiss fallback for browsers without <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutsideRef.current = isOutside(e);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutsideRef.current && isOutside(e)) {
        dialog.close();
      }
      pressedOutsideRef.current = false;
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  useEffect(() => {
    if (transcriptRef.current) {
      transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
    }
  }, [transcript]);

  const isInCall = callState === "connecting" || callState === "connected";
  const bannerError = getModalError(errorMessage, chatError);

  const statusText =
    callState === "connecting"
      ? "Connecting"
      : callState === "connected"
        ? formatCallTimer(elapsedSeconds)
        : callState === "ended"
          ? "Call ended"
          : "Ready to call";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="phone-modal-title"
      {...({ closedby: "any" } as Record<string, string>)}
      className="glass-panel-strong m-auto w-[calc(100%-1.5rem)] max-w-[400px] rounded-[28px] p-0 text-[#26222E] shadow-2xl open:flex open:flex-col"
    >
      {/* Top bar */}
      <div className="flex items-center justify-between border-b border-white/50 px-5 py-3">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              callState === "connected"
                ? "bg-[#3A86F5]"
                : callState === "connecting"
                  ? "bg-[#3A86F5]/60"
                  : "bg-[#4D465A]/40"
            }`}
            aria-hidden="true"
          />
          <span className="text-xs font-medium text-[#4D465A]">
            Voice call
          </span>
        </div>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Close voice call modal"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[#4D465A] transition-colors hover:bg-white/60 hover:text-[#26222E]"
        >
          <svg
            className="h-4 w-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>

      {/* Caller identity and waveform orb */}
      <div className="flex flex-col items-center px-6 pt-5 pb-4 text-center">
        <h2
          id="phone-modal-title"
          className="font-heading text-xl font-normal text-[#26222E]"
        >
          Meridian Reception
        </h2>

        <p
          className={`mt-1 text-sm tabular-nums ${
            callState === "connected" ? "text-[#3A86F5]" : "text-[#4D465A]"
          }`}
          aria-live="polite"
        >
          {statusText}
        </p>

        <div className="mt-4 w-full">
          <AudioWaveform
            analyserNode={analyserNode}
            callState={callState}
            isMuted={isMuted}
            size="md"
          />
        </div>

        {bannerError && (
          <div
            role="alert"
            className="mt-3 w-full rounded-[14px] border border-[#D9534F]/30 bg-[#D9534F]/10 px-3.5 py-2 text-xs text-[#992B28]"
          >
            {bannerError}
          </div>
        )}
      </div>

      {/* In-call booking confirmation card */}
      {lastBookedAppointment && (
        <div className="mx-4 mb-3 rounded-[14px] border border-[#3A86F5]/30 bg-white/80 p-3.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#3A86F5]">
            <svg
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
            <span>Appointment confirmed</span>
          </div>
          <p className="mt-1.5 text-sm font-medium text-[#26222E]">
            {lastBookedAppointment.doctor_name}
          </p>
          <p className="mt-0.5 text-xs text-[#4D465A] tabular-nums">
            {formatDateLabel(lastBookedAppointment.date)} ·{" "}
            {formatSlotTime(lastBookedAppointment.time)}
          </p>
          <p className="mt-1 text-xs text-[#4D465A]">
            Patient: {lastBookedAppointment.patient_name}
          </p>
        </div>
      )}

      {/* Live transcript */}
      <div
        ref={transcriptRef}
        className="mx-4 h-44 space-y-2.5 overflow-y-auto rounded-[14px] border border-white/60 bg-white/55 p-3.5"
        aria-live="polite"
        aria-label="In-call transcript"
      >
        {transcript.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center">
            <p className="text-xs text-[#4D465A]">
              {callState === "connecting"
                ? "Waiting for reception to answer."
                : "Conversation transcript appears here."}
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
                  className={`max-w-[65ch] rounded-[14px] px-3 py-2 text-xs leading-relaxed ${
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

      {/* Text composer */}
      <form
        onSubmit={handleSendText}
        className="mx-4 mt-3 flex items-center gap-2"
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
          className="min-h-[44px] rounded-full bg-[#3A86F5] px-5 text-sm font-medium text-white transition-colors hover:bg-[#2B75E4] disabled:opacity-50"
        >
          Send
        </button>
      </form>

      {/* Bottom controls */}
      <div className="mt-4 flex items-center justify-center gap-3 border-t border-white/50 px-6 py-4">
        {isInCall ? (
          <>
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
              autoFocus
              className="min-h-[44px] rounded-full bg-[#D9534F] px-6 text-sm font-medium text-white transition-colors hover:bg-[#C64541]"
            >
              End call
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onStartCall}
              autoFocus
              className="min-h-[44px] rounded-full bg-[#3A86F5] px-6 text-sm font-medium text-white transition-colors hover:bg-[#2B75E4]"
            >
              {callState === "ended" ? "Call again" : "Start call"}
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] rounded-full border border-white/60 bg-white/70 px-5 text-sm font-medium text-[#26222E] transition-colors hover:bg-white/90"
            >
              Close
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
