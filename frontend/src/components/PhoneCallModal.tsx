"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AudioWaveform } from "@/components/AudioWaveform";
import { sendChatMessage } from "@/lib/api";
import { formatCallTimer, formatDateLabel, formatSlotTime } from "@/lib/format";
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

  const statusText =
    callState === "connecting"
      ? "Ringing…"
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
      className="m-auto w-[calc(100%-1.5rem)] max-w-[390px] rounded-[2.25rem] border-[6px] border-[#14181F] bg-[#FAFAF8] p-0 text-[#14181F] shadow-2xl open:flex open:flex-col"
    >
      {/* Top phone bezel / header */}
      <div className="flex items-center justify-between border-b border-[#E7E5E4] bg-white px-5 py-3.5">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              callState === "connected"
                ? "bg-[#0F766E]"
                : callState === "connecting"
                  ? "bg-amber-500 animate-pulse"
                  : "bg-[#94A3B8]"
            }`}
            aria-hidden="true"
          />
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#64748B]">
            Meridian Voice
          </span>
        </div>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Close phone screen"
          className="rounded-full p-1.5 text-[#64748B] transition-colors hover:bg-[#FAFAF8] hover:text-[#14181F]"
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

      {/* Caller identity & waveform */}
      <div className="flex flex-col items-center px-6 pt-6 pb-4 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#0F766E]/20 bg-[#0F766E]/10 text-[#0F766E]">
          <svg
            className="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
        </div>

        <h2
          id="phone-modal-title"
          className="mt-3 font-heading text-xl font-medium text-[#14181F]"
        >
          Meridian Reception
        </h2>

        <p
          className={`mt-1 font-mono text-sm tabular-nums ${
            callState === "connected" ? "text-[#0F766E]" : "text-[#64748B]"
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
          />
        </div>

        {errorMessage && (
          <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-800">
            {errorMessage}
          </p>
        )}
      </div>

      {/* In-call booking confirmation card */}
      {lastBookedAppointment && (
        <div className="mx-4 mb-3 rounded-2xl border border-[#0F766E]/30 bg-white p-3.5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#0F766E]">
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
            <span>Appointment Confirmed</span>
          </div>
          <p className="mt-1.5 text-sm font-medium text-[#14181F]">
            {lastBookedAppointment.doctor_name}
          </p>
          <p className="mt-0.5 font-mono text-xs text-[#64748B] tabular-nums">
            {formatDateLabel(lastBookedAppointment.date)} ·{" "}
            {formatSlotTime(lastBookedAppointment.time)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Patient: {lastBookedAppointment.patient_name}
          </p>
        </div>
      )}

      {/* Live transcript inside phone */}
      <div
        ref={transcriptRef}
        className="mx-4 h-44 overflow-y-auto rounded-2xl border border-[#E7E5E4] bg-white p-3.5 space-y-2.5"
        aria-live="polite"
        aria-label="In-call transcript"
      >
        {transcript.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center">
            <p className="text-xs text-[#64748B]">
              {callState === "connecting"
                ? "Waiting for reception to answer…"
                : "Conversation transcript will appear here."}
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
                <div
                  className={`max-w-[88%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                    isUser
                      ? "bg-[#0F766E] text-white"
                      : "bg-[#FAFAF8] border border-[#E7E5E4] text-[#14181F]"
                  }`}
                >
                  {entry.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      {chatError && (
        <div
          role="alert"
          className="mx-4 mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-800"
        >
          {chatError}
        </div>
      )}

      <form
        onSubmit={handleSendText}
        className="mx-4 mt-2.5 flex items-center gap-1.5"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type a message…"
          className="flex-1 rounded-full border border-[#E7E5E4] bg-white px-3.5 py-1.5 text-xs text-[#14181F] placeholder:text-[#94A3B8] outline-none focus:border-[#0F766E]"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          className="rounded-full bg-[#0F766E] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-50"
        >
          {sending ? "…" : "Send"}
        </button>
      </form>

      {/* Bottom phone call controls */}
      <div className="mt-4 flex items-center justify-center gap-4 border-t border-[#E7E5E4] bg-white px-6 py-5">
        {isInCall ? (
          <>
            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={isMuted}
              className={`flex h-12 items-center gap-2 rounded-full border px-5 text-sm font-medium transition-colors ${
                isMuted
                  ? "border-[#14181F] bg-[#14181F] text-white"
                  : "border-[#E7E5E4] bg-[#FAFAF8] text-[#14181F] hover:bg-[#E7E5E4]/40"
              }`}
            >
              {isMuted ? "Unmute" : "Mute"}
            </button>

            <button
              type="button"
              onClick={onEndCall}
              autoFocus
              className="flex h-12 items-center gap-2 rounded-full bg-[#B91C1C] px-6 text-sm font-medium text-white transition-colors hover:bg-[#991B1B]"
            >
              End Call
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onStartCall}
              autoFocus
              className="flex h-12 items-center gap-2 rounded-full bg-[#0F766E] px-6 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
            >
              {callState === "ended" ? "Call Again" : "Start Call"}
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="flex h-12 items-center rounded-full border border-[#E7E5E4] bg-white px-5 text-sm font-medium text-[#14181F] transition-colors hover:bg-[#FAFAF8]"
            >
              Close
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
