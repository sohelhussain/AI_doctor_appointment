"use client";

import { formatDateLabel, formatSlotTime } from "@/lib/format";
import type { Doctor, Slot } from "@/types/clinic";

interface DoctorsSectionProps {
  doctors: Doctor[];
}

function groupSlotsByDate(slots: Slot[]): Array<{ date: string; slots: Slot[] }> {
  const map = new Map<string, Slot[]>();
  for (const slot of slots) {
    const existing = map.get(slot.date);
    if (existing) {
      existing.push(slot);
    } else {
      map.set(slot.date, [slot]);
    }
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 7)
    .map(([date, dateSlots]) => ({
      date,
      slots: [...dateSlots].sort((a, b) => a.time.localeCompare(b.time)),
    }));
}

export function DoctorsSection({ doctors }: DoctorsSectionProps) {
  return (
    <section aria-labelledby="doctors-heading" className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h2
          id="doctors-heading"
          className="font-heading text-2xl font-medium text-[#14181F]"
        >
          Physicians & Availability
        </h2>
        <span className="text-xs font-medium uppercase tracking-[0.12em] text-[#64748B]">
          Next 7 Days
        </span>
      </div>

      {doctors.length === 0 ? (
        <div className="rounded-2xl border border-[#E7E5E4] bg-white p-8 text-center text-sm text-[#64748B]">
          Physician schedules will appear once the clinic backend is online.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {doctors.map((doctor) => {
            const grouped = groupSlotsByDate(doctor.slots || []);
            const openCount = (doctor.slots || []).filter(
              (s) => !s.is_booked
            ).length;

            return (
              <article
                key={doctor.id}
                className="flex flex-col justify-between rounded-2xl border border-[#E7E5E4] bg-white p-6 shadow-[0_1px_2px_rgba(20,24,31,0.03)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-heading text-lg font-medium text-[#14181F]">
                        {doctor.name}
                      </h3>
                      <p className="text-sm font-medium text-[#0F766E]">
                        {doctor.speciality}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-[#E7E5E4] bg-[#FAFAF8] px-2.5 py-0.5 font-mono text-xs text-[#64748B]">
                      {openCount} open
                    </span>
                  </div>

                  {doctor.bio && (
                    <p className="mt-2.5 text-sm leading-relaxed text-[#64748B]">
                      {doctor.bio}
                    </p>
                  )}
                </div>

                <div className="mt-5 space-y-3 border-t border-[#E7E5E4] pt-4">
                  {grouped.length === 0 ? (
                    <p className="text-xs text-[#64748B]">
                      No upcoming slots listed.
                    </p>
                  ) : (
                    grouped.map(({ date, slots }) => {
                      const openSlots = slots.filter((s) => !s.is_booked);
                      return (
                        <div
                          key={date}
                          className="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:gap-3"
                        >
                          <span className="w-24 shrink-0 text-xs font-medium text-[#64748B]">
                            {formatDateLabel(date)}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {openSlots.length === 0 ? (
                              <span className="text-xs text-[#94A3B8]">
                                Full
                              </span>
                            ) : (
                              slots.map((slot) => (
                                <span
                                  key={slot.id}
                                  className={`rounded-md border px-2 py-0.5 font-mono text-xs tabular-nums ${
                                    slot.is_booked
                                      ? "border-[#E7E5E4]/70 bg-[#FAFAF8] text-[#94A3B8] line-through"
                                      : "border-[#0F766E]/25 bg-[#0F766E]/5 text-[#115E59]"
                                  }`}
                                >
                                  {formatSlotTime(slot.time)}
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
