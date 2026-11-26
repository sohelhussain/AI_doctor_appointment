"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppointmentsSection } from "@/components/AppointmentsSection";
import { CallPanel } from "@/components/CallPanel";
import { DoctorsSection } from "@/components/DoctorsSection";
import { Header } from "@/components/Header";
import { PhoneCallModal } from "@/components/PhoneCallModal";
import { ToastBanner } from "@/components/ToastBanner";
import { useClinicEvents } from "@/hooks/useClinicEvents";
import { useWebRTCCall } from "@/hooks/useWebRTCCall";
import { formatDateLabel, formatSlotTime } from "@/lib/format";

type MobileTab = "call" | "doctors" | "appointments";

interface ToastState {
  message: string;
  variant: "booked" | "cancelled";
}

export default function HomePage() {
  const [isPhoneModalOpen, setIsPhoneModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<MobileTab>("call");
  const [toast, setToast] = useState<ToastState | null>(null);
  const lastToastedKeyRef = useRef<string | null>(null);

  const {
    callState,
    isMuted,
    elapsedSeconds,
    errorMessage,
    analyserNode,
    startCall,
    endCall,
    toggleMute,
    resetCallState,
  } = useWebRTCCall();

  const isCallActive =
    callState === "connecting" || callState === "connected";

  const {
    doctors,
    appointments,
    transcript,
    connectionStatus,
    sseError,
    highlightedIds,
    lastBookedAppointment,
    clearLastBookedAppointment,
  } = useClinicEvents(isCallActive);

  useEffect(() => {
    if (highlightedIds.size === 0) return;
    const highlightedAppt = appointments.find((appt) =>
      highlightedIds.has(appt.id)
    );
    if (!highlightedAppt) return;

    const eventKey = `${highlightedAppt.id}:${highlightedAppt.status}:${highlightedAppt.updated_at}`;
    if (lastToastedKeyRef.current === eventKey) return;
    lastToastedKeyRef.current = eventKey;

    if (highlightedAppt.status === "cancelled") {
      setToast({ message: "Cancelled.", variant: "cancelled" });
    } else {
      setToast({
        message: `Booked. ${highlightedAppt.doctor_name}, ${formatDateLabel(highlightedAppt.date)}, ${formatSlotTime(highlightedAppt.time)}.`,
        variant: "booked",
      });
    }
  }, [appointments, highlightedIds]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      setToast(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleOpenPhoneModal = useCallback(() => {
    setIsPhoneModalOpen(true);
    if (callState === "idle" || callState === "ended") {
      clearLastBookedAppointment();
      void startCall();
    }
  }, [callState, clearLastBookedAppointment, startCall]);

  const handleClosePhoneModal = useCallback(() => {
    setIsPhoneModalOpen(false);
    if (callState === "ended") {
      resetCallState();
    }
  }, [callState, resetCallState]);

  const handleStartCallFromPanel = useCallback(() => {
    clearLastBookedAppointment();
    void startCall();
  }, [clearLastBookedAppointment, startCall]);

  return (
    <div className="flex min-h-dvh flex-col overflow-x-hidden text-[#26222E] lg:h-dvh lg:overflow-hidden">
      <Header
        connectionStatus={connectionStatus}
        callState={callState}
        onOpenPhoneModal={handleOpenPhoneModal}
      />

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 min-h-0 flex-col px-4 pt-4 pb-24 lg:px-6 lg:py-5">
        <div className="flex-1 min-h-0 lg:grid lg:grid-cols-[300px_minmax(0,1fr)_310px] lg:gap-5">
          <div
            className={
              activeTab === "doctors"
                ? "flex h-full min-h-0 flex-col"
                : "hidden lg:flex lg:h-full lg:min-h-0 lg:flex-col"
            }
          >
            <DoctorsSection doctors={doctors} />
          </div>

          <div
            className={
              activeTab === "call"
                ? "flex h-full min-h-0 flex-col"
                : "hidden lg:flex lg:h-full lg:min-h-0 lg:flex-col"
            }
          >
            <CallPanel
              callState={callState}
              isMuted={isMuted}
              elapsedSeconds={elapsedSeconds}
              errorMessage={isPhoneModalOpen ? null : errorMessage}
              sseError={sseError}
              analyserNode={analyserNode}
              transcript={transcript}
              onStartCall={handleStartCallFromPanel}
              onEndCall={endCall}
              onToggleMute={toggleMute}
            />
          </div>

          <div
            className={
              activeTab === "appointments"
                ? "flex h-full min-h-0 flex-col"
                : "hidden lg:flex lg:h-full lg:min-h-0 lg:flex-col"
            }
          >
            <AppointmentsSection
              appointments={appointments}
              highlightedIds={highlightedIds}
            />
          </div>
        </div>
      </main>

      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-black/[0.08] bg-white/85 px-3 py-2 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 gap-2">
          {(
            [
              { id: "call", label: "Call" },
              { id: "doctors", label: "Doctors" },
              { id: "appointments", label: "Appointments" },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] rounded-full px-3 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-[#3A86F5] text-white"
                    : "text-[#4D465A] hover:bg-black/5"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      <ToastBanner
        message={toast?.message ?? null}
        variant={toast?.variant}
        onDismiss={() => setToast(null)}
      />

      <PhoneCallModal
        isOpen={isPhoneModalOpen}
        callState={callState}
        isMuted={isMuted}
        elapsedSeconds={elapsedSeconds}
        errorMessage={errorMessage}
        analyserNode={analyserNode}
        transcript={transcript}
        lastBookedAppointment={lastBookedAppointment}
        onClose={handleClosePhoneModal}
        onStartCall={handleStartCallFromPanel}
        onEndCall={endCall}
        onToggleMute={toggleMute}
      />
    </div>
  );
}
