"use client";

import { useCallback, useState } from "react";
import { AppointmentsSection } from "@/components/AppointmentsSection";
import { CallPanel } from "@/components/CallPanel";
import { DoctorsSection } from "@/components/DoctorsSection";
import { Header } from "@/components/Header";
import { PhoneCallModal } from "@/components/PhoneCallModal";
import { useClinicEvents } from "@/hooks/useClinicEvents";
import { useWebRTCCall } from "@/hooks/useWebRTCCall";

export default function HomePage() {
  const [isPhoneModalOpen, setIsPhoneModalOpen] = useState(false);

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
    highlightedIds,
    lastBookedAppointment,
    clearLastBookedAppointment,
  } = useClinicEvents(isCallActive);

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
    <div className="min-h-screen flex flex-col bg-[#FAFAF8] text-[#14181F]">
      <Header
        connectionStatus={connectionStatus}
        callState={callState}
        onOpenPhoneModal={handleOpenPhoneModal}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-12 px-5 py-8 sm:px-8 sm:py-12">
        <CallPanel
          callState={callState}
          isMuted={isMuted}
          elapsedSeconds={elapsedSeconds}
          errorMessage={errorMessage}
          transcript={transcript}
          onStartCall={handleStartCallFromPanel}
          onEndCall={endCall}
          onToggleMute={toggleMute}
        />

        <DoctorsSection doctors={doctors} />

        <AppointmentsSection
          appointments={appointments}
          highlightedIds={highlightedIds}
        />
      </main>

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
