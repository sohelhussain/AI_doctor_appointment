"use client";

import { useEffect, useState, type FormEvent } from "react";
import { bookAppointment } from "@/lib/api";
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
  const [selected, setSelected] = useState<{
    doctor: Doctor;
    slot: Slot;
  } | null>(null);
  const [patientName, setPatientName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingSuccess, setBookingSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!bookingSuccess) return;
    const timer = setTimeout(() => {
      setBookingSuccess(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [bookingSuccess]);

  const handleOpenSlot = (doctor: Doctor, slot: Slot) => {
    if (slot.is_booked) return;
    setSelected({ doctor, slot });
    setBookingError(null);
    setBookingSuccess(null);
  };

  const handleBookSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!patientName.trim() || !phoneNumber.trim()) {
      setBookingError("Please enter both your name and phone number.");
      return;
    }

    setSubmitting(true);
    setBookingError(null);
    try {
      await bookAppointment({
        doctor_id: selected.doctor.id,
        slot_id: selected.slot.id,
        patient_name: patientName.trim(),
        phone_number: phoneNumber.trim(),
      });
      setBookingSuccess(
        `Booked with ${selected.doctor.name} on ${formatDateLabel(selected.slot.date)} at ${formatSlotTime(selected.slot.time)}.`
      );
      setPatientName("");
      setPhoneNumber("");
      setSelected(null);
    } catch (err) {
      setBookingError(
        err instanceof Error ? err.message : "Could not book that slot."
      );
    } finally {
      setSubmitting(false);
    }
  };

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
          Click any open time to book
        </span>
      </div>

      {bookingSuccess && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-[#0F766E]/30 bg-[#0F766E]/5 px-4 py-3 text-sm text-[#115E59]"
        >
          <span>{bookingSuccess}</span>
          <button
            type="button"
            onClick={() => setBookingSuccess(null)}
            className="ml-4 text-xs font-medium underline hover:no-underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {selected && (
        <form
          onSubmit={handleBookSubmit}
          className="rounded-2xl border border-[#0F766E]/40 bg-white p-5 shadow-[0_4px_16px_rgba(15,118,110,0.08)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#0F766E]">
                Confirm Appointment
              </p>
              <h3 className="mt-0.5 font-heading text-lg font-medium text-[#14181F]">
                {selected.doctor.name} · {selected.doctor.speciality}
              </h3>
              <p className="font-mono text-xs text-[#64748B]">
                {formatDateLabel(selected.slot.date)} at{" "}
                {formatSlotTime(selected.slot.time)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="rounded-full border border-[#E7E5E4] px-3 py-1 text-xs font-medium text-[#64748B] hover:bg-[#FAFAF8]"
            >
              Cancel
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#64748B]">
              Patient Name
              <input
                type="text"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="e.g. Jordan Lee"
                className="mt-1 w-full rounded-xl border border-[#E7E5E4] bg-[#FAFAF8] px-3 py-2 text-sm text-[#14181F] outline-none focus:border-[#0F766E]"
              />
            </label>
            <label className="block text-xs font-medium text-[#64748B]">
              Phone Number
              <input
                type="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="e.g. 555-0199"
                className="mt-1 w-full rounded-xl border border-[#E7E5E4] bg-[#FAFAF8] px-3 py-2 font-mono text-sm text-[#14181F] outline-none focus:border-[#0F766E]"
              />
            </label>
          </div>

          {bookingError && (
            <p className="mt-3 text-xs text-red-700">{bookingError}</p>
          )}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-full bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
            >
              {submitting ? "Booking…" : "Confirm Booking"}
            </button>
          </div>
        </form>
      )}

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
                              slots.map((slot) =>
                                slot.is_booked ? (
                                  <span
                                    key={slot.id}
                                    className="rounded-md border border-[#E7E5E4]/70 bg-[#FAFAF8] px-2 py-0.5 font-mono text-xs tabular-nums text-[#94A3B8] line-through"
                                  >
                                    {formatSlotTime(slot.time)}
                                  </span>
                                ) : (
                                  <button
                                    key={slot.id}
                                    type="button"
                                    onClick={() => handleOpenSlot(doctor, slot)}
                                    className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-xs tabular-nums transition-colors ${
                                      selected?.slot.id === slot.id
                                        ? "border-[#0F766E] bg-[#0F766E] text-white"
                                        : "border-[#0F766E]/25 bg-[#0F766E]/5 text-[#115E59] hover:border-[#0F766E] hover:bg-[#0F766E]/15"
                                    }`}
                                  >
                                    {formatSlotTime(slot.time)}
                                  </button>
                                )
                              )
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
