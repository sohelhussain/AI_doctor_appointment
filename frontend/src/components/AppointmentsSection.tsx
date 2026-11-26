"use client";

import { useMemo } from "react";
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
  const sortedAppointments = useMemo(() => {
    return [...appointments].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
  }, [appointments]);

  return (
    <section
      aria-labelledby="appointments-heading"
      className="glass-panel flex h-full min-h-0 flex-col rounded-[20px] p-4 lg:p-5"
    >
      <div className="shrink-0 flex items-baseline justify-between">
        <h2
          id="appointments-heading"
          className="font-heading text-lg font-normal text-[#26222E]"
        >
          Appointments
        </h2>
        <span className="text-xs text-[#4D465A] tabular-nums">
          {appointments.filter((a) => a.status === "booked").length} active
        </span>
      </div>

      <div className="mt-4 flex-1 min-h-0 overflow-y-auto pr-0.5">
        {sortedAppointments.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#4D465A]">
            No appointments yet. Start a call or pick a time.
          </p>
        ) : (
          <div className="space-y-2.5">
            {sortedAppointments.map((appt) => {
              const isHighlighted = highlightedIds.has(appt.id);
              const isCancelled = appt.status === "cancelled";

              return (
                <div
                  key={appt.id}
                  className={`rounded-[14px] bg-white/75 p-3.5 ring-1 ring-black/[0.06] transition-colors ${
                    isHighlighted ? "animate-row-highlight" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium text-[#26222E]">
                      {appt.patient_name}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        isCancelled
                          ? "bg-[#D9534F]/12 text-[#D9534F]"
                          : "bg-[#3A86F5]/12 text-[#3A86F5]"
                      }`}
                    >
                      {isCancelled ? "Cancelled" : "Booked"}
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-[#4D465A]">
                    {appt.doctor_name}, {appt.speciality}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="font-medium text-[#26222E]">
                      {formatDateLabel(appt.date)}, {formatSlotTime(appt.time)}
                    </span>
                    <span className="text-[#4D465A]">{appt.phone_number}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
