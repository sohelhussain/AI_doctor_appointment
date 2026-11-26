"use client";

import { formatDateLabel, formatSlotTime } from "@/lib/format";
import type { Appointment } from "@/types/clinic";

interface AppointmentsSectionProps {
  appointments: Appointment[];
  highlightedIds: Set<string>;
}

export function AppointmentsSection({
  appointments,
  highlightedIds,
}: AppointmentsSectionProps) {
  return (
    <section aria-labelledby="appointments-heading" className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h2
          id="appointments-heading"
          className="font-heading text-2xl font-medium text-[#14181F]"
        >
          Appointments
        </h2>
        <span className="font-mono text-xs text-[#64748B]">
          {appointments.filter((a) => a.status === "booked").length} active
        </span>
      </div>

      {appointments.length === 0 ? (
        <div className="rounded-2xl border border-[#E7E5E4] bg-white p-8 text-center text-sm text-[#64748B]">
          No appointments scheduled yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {appointments.map((appt) => {
            const isHighlighted = highlightedIds.has(appt.id);
            const isCancelled = appt.status === "cancelled";

            return (
              <div
                key={appt.id}
                className={`flex flex-col justify-between gap-3 rounded-2xl border border-[#E7E5E4] bg-white px-5 py-4 transition-colors sm:flex-row sm:items-center ${
                  isHighlighted ? "animate-appointment-highlight" : ""
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-medium text-[#14181F]">
                      {appt.patient_name}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider ${
                        isCancelled
                          ? "bg-[#FAFAF8] text-[#64748B] border border-[#E7E5E4]"
                          : "bg-[#0F766E]/10 text-[#115E59]"
                      }`}
                    >
                      {appt.status}
                    </span>
                  </div>
                  <p className="text-sm text-[#64748B]">
                    {appt.doctor_name} · {appt.speciality}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 sm:text-right">
                  <span className="font-mono text-sm text-[#14181F] tabular-nums">
                    {formatDateLabel(appt.date)} · {formatSlotTime(appt.time)}
                  </span>
                  <span className="font-mono text-xs text-[#64748B] tabular-nums">
                    {appt.phone_number}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
