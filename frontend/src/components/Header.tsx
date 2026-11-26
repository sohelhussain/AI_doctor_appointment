"use client";

import type { CallState, ConnectionStatus } from "@/types/clinic";

interface HeaderProps {
  connectionStatus: ConnectionStatus;
  callState: CallState;
  onOpenPhoneModal: () => void;
}

const STATUS_CONFIG: Record<
  ConnectionStatus,
  { label: string; dotClass: string; pillClass: string }
> = {
  live: {
    label: "Live",
    dotClass: "bg-[#0F766E]",
    pillClass: "border-[#0F766E]/25 bg-[#0F766E]/8 text-[#115E59]",
  },
  connecting: {
    label: "Connecting",
    dotClass: "bg-amber-500 animate-pulse",
    pillClass: "border-[#E7E5E4] bg-white text-[#64748B]",
  },
  offline: {
    label: "Offline",
    dotClass: "bg-[#94A3B8]",
    pillClass: "border-[#E7E5E4] bg-white text-[#64748B]",
  },
};

export function Header({
  connectionStatus,
  callState,
  onOpenPhoneModal,
}: HeaderProps) {
  const status = STATUS_CONFIG[connectionStatus];
  const isInCall = callState === "connecting" || callState === "connected";

  return (
    <header className="border-b border-[#E7E5E4] bg-[#FAFAF8]/90 backdrop-blur-sm sticky top-0 z-20">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <div className="flex items-baseline gap-3">
          <h1 className="font-heading text-2xl font-medium tracking-tight text-[#14181F] sm:text-[1.75rem]">
            Meridian Health
          </h1>
          <span className="hidden text-xs font-medium uppercase tracking-[0.12em] text-[#64748B] sm:inline">
            Voice Reception
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${status.pillClass}`}
            aria-live="polite"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${status.dotClass}`}
              aria-hidden="true"
            />
            <span>{status.label}</span>
          </div>

          <button
            type="button"
            onClick={onOpenPhoneModal}
            className="inline-flex items-center gap-2 rounded-full bg-[#0F766E] px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#115E59] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E]"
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
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
            <span>{isInCall ? "Active Call" : "Try Call"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
