"use client";

import type { CallState, ConnectionStatus } from "@/types/clinic";

interface HeaderProps {
  connectionStatus: ConnectionStatus;
  callState: CallState;
  onOpenPhoneModal: () => void;
}

export function Header({
  connectionStatus,
  callState,
  onOpenPhoneModal,
}: HeaderProps) {
  const isConnected = connectionStatus === "live";
  const isInCall = callState === "connecting" || callState === "connected";

  return (
    <header className="shrink-0 border-b border-black/[0.06] bg-white/55 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 px-4 py-3 lg:px-6">
        <h1 className="font-heading text-xl font-normal tracking-tight text-[#26222E]">
          Meridian Health
        </h1>

        <div className="flex items-center gap-3">
          <div
            className="inline-flex items-center gap-2 rounded-full bg-white/70 px-3 py-1.5 text-xs font-medium text-[#4D465A] ring-1 ring-black/[0.06]"
            aria-live="polite"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isConnected
                  ? "bg-[#3A86F5]"
                  : "animate-pulse bg-[#4D465A]/45"
              }`}
              aria-hidden="true"
            />
            <span>{isConnected ? "Connected" : "Reconnecting"}</span>
          </div>

          <button
            type="button"
            onClick={onOpenPhoneModal}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#3A86F5] px-4 text-sm font-medium text-white transition-colors hover:bg-[#2F76E2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3A86F5] lg:min-h-[38px]"
          >
            {isInCall ? "Active call" : "Try call"}
          </button>
        </div>
      </div>
    </header>
  );
}
