"use client";

import { useMemo, useState, type FormEvent } from "react";
import { bookAppointment } from "@/lib/api";
import {
  formatDateLabel,
  formatSlotTime,
  parseCalendarDate,
} from "@/lib/format";
import type { Doctor, Slot } from "@/types/clinic";

interface DoctorsSectionProps {
  doctors: Doctor[];
}

function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getNextSevenDays(doctors: Doctor[]): string[] {
  const uniqueDates = new Set<string>();
  for (const doctor of doctors) {
    for (const slot of doctor.slots || []) {
      uniqueDates.add(slot.date);
    }
  }

  const sorted = Array.from(uniqueDates).sort((a, b) => a.localeCompare(b));
  if (sorted.length === 0) {
    return [];
  }
  if (sorted.length >= 7) {
    return sorted.slice(0, 7);
  }

  const result = [...sorted];
  const base = parseCalendarDate(sorted[0]);
  for (let i = 0; result.length < 7 && i < 14; i++) {
    const candidate = new Date(base);
    candidate.setDate(base.getDate() + i);
    const iso = toLocalIsoDate(candidate);
    if (!result.includes(iso)) {
      result.push(iso);
    }
  }

  return result.sort((a, b) => a.localeCompare(b)).slice(0, 7);
}

function formatDayChip(dateStr: string): string {
  const date = parseCalendarDate(dateStr);
  const weekday = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
  }).format(date);
  const day = date.getDate();
  return `${weekday} ${day}`;
}

function formatShortDoctorName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 3 && parts[0] === "Dr.") {
    return `Dr. ${parts[parts.length - 1]}`;
  }
  return name;
}

export function DoctorsSection({ doctors }: DoctorsSectionProps) {
  const days = useMemo(() => getNextSevenDays(doctors), [doctors]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("all");
  const [userSelectedDate, setUserSelectedDate] = useState<string | null>(null);
  const [selected, setSelected] = useState<{
    doctor: Doctor;
    slot: Slot;
  } | null>(null);
  const [patientName, setPatientName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  const activeDate =
    userSelectedDate && days.includes(userSelectedDate)
      ? userSelectedDate
      : days[0] ?? "";

  const filteredDoctors = useMemo(() => {
    if (selectedDoctorId === "all") return doctors;
    return doctors.filter((d) => d.id === selectedDoctorId);
  }, [doctors, selectedDoctorId]);

  const doctorOpenSlots = useMemo(() => {
    return filteredDoctors.map((doctor) => {
      const openSlots = (doctor.slots || [])
        .filter((s) => s.date === activeDate && !s.is_booked)
        .sort((a, b) => a.time.localeCompare(b.time));
      return { doctor, openSlots };
    });
  }, [filteredDoctors, activeDate]);

  const totalOpenForDay = doctorOpenSlots.reduce(
    (sum, item) => sum + item.openSlots.length,
    0
  );

  const handleOpenSlot = (doctor: Doctor, slot: Slot) => {
    if (slot.is_booked) return;
    setSelected({ doctor, slot });
    setBookingError(null);
  };

  const handleCancelForm = () => {
    setSelected(null);
    setBookingError(null);
  };

  const handleBookSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!patientName.trim() || !phoneNumber.trim()) {
      setBookingError("Enter both patient name and phone number.");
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
    <section
      aria-labelledby="doctors-heading"
      className="glass-panel flex h-full min-h-0 flex-col rounded-[20px] p-4 lg:p-5"
    >
      <div className="shrink-0 space-y-3">
        <h2
          id="doctors-heading"
          className="font-heading text-lg font-normal text-[#26222E]"
        >
          Doctors
        </h2>

        {doctors.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by doctor">
            <button
              type="button"
              onClick={() => setSelectedDoctorId("all")}
              className={`min-h-[44px] min-w-[44px] rounded-full px-3 text-xs font-medium transition-colors lg:min-h-[32px] ${
                selectedDoctorId === "all"
                  ? "bg-[#3A86F5] text-white"
                  : "bg-white/65 text-[#4D465A] ring-1 ring-black/[0.06] hover:bg-white"
              }`}
            >
              All
            </button>
            {doctors.map((doctor) => {
              const active = selectedDoctorId === doctor.id;
              return (
                <button
                  key={doctor.id}
                  type="button"
                  onClick={() => setSelectedDoctorId(doctor.id)}
                  className={`min-h-[44px] rounded-full px-3 text-xs font-medium transition-colors lg:min-h-[32px] ${
                    active
                      ? "bg-[#3A86F5] text-white"
                      : "bg-white/65 text-[#4D465A] ring-1 ring-black/[0.06] hover:bg-white"
                  }`}
                >
                  {formatShortDoctorName(doctor.name)}
                </button>
              );
            })}
          </div>
        )}

        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label="Select day"
        >
          {days.map((dateStr) => {
            const active = dateStr === activeDate;
            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => {
                  setUserSelectedDate(dateStr);
                  setSelected(null);
                  setBookingError(null);
                }}
                className={`min-h-[44px] rounded-full px-2.5 text-xs font-medium tabular-nums transition-colors lg:min-h-[32px] ${
                  active
                    ? "bg-[#3A86F5] text-white"
                    : "bg-white/65 text-[#4D465A] ring-1 ring-black/[0.06] hover:bg-white"
                }`}
              >
                {formatDayChip(dateStr)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-4">
        {selected && (
          <form
            onSubmit={handleBookSubmit}
            className="rounded-[14px] bg-white/85 p-3.5 ring-1 ring-[#3A86F5]/30"
          >
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-[#26222E]">
                {selected.doctor.name}
              </p>
              <p className="text-xs text-[#4D465A] tabular-nums">
                {formatDateLabel(selected.slot.date)},{" "}
                {formatSlotTime(selected.slot.time)}
              </p>
            </div>

            <div className="mt-3 space-y-2.5">
              <label className="block text-xs font-medium text-[#4D465A]">
                Patient name
                <input
                  type="text"
                  required
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  placeholder="Jordan Lee"
                  className="mt-1 min-h-[44px] w-full rounded-[10px] border border-black/10 bg-white px-3 py-2 text-sm text-[#26222E] outline-none focus:border-[#3A86F5] lg:min-h-[38px]"
                />
              </label>

              <label className="block text-xs font-medium text-[#4D465A]">
                Phone number
                <input
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="555-0199"
                  className="mt-1 min-h-[44px] w-full rounded-[10px] border border-black/10 bg-white px-3 py-2 text-sm text-[#26222E] tabular-nums outline-none focus:border-[#3A86F5] lg:min-h-[38px]"
                />
              </label>
            </div>

            {bookingError && (
              <p className="mt-2 text-xs text-[#D9534F]">{bookingError}</p>
            )}

            <div className="mt-3 flex items-center gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] flex-1 rounded-full bg-[#3A86F5] px-4 text-xs font-medium text-white transition-colors hover:bg-[#2F76E2] disabled:opacity-60 lg:min-h-[36px]"
              >
                {submitting ? "Booking..." : "Confirm"}
              </button>
              <button
                type="button"
                onClick={handleCancelForm}
                className="min-h-[44px] flex-1 rounded-full bg-[#D9534F] px-4 text-xs font-medium text-white transition-colors hover:bg-[#C44541] lg:min-h-[36px]"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {doctors.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#4D465A]">
            Loading schedules.
          </p>
        ) : totalOpenForDay === 0 ? (
          <p className="py-6 text-center text-sm text-[#4D465A]">
            No open times
          </p>
        ) : (
          <div className="space-y-4">
            {doctorOpenSlots.map(({ doctor, openSlots }) => {
              if (openSlots.length === 0) return null;
              return (
                <div key={doctor.id} className="space-y-2">
                  <div>
                    <h3 className="text-sm font-medium text-[#26222E]">
                      {doctor.name}
                    </h3>
                    <p className="text-xs text-[#4D465A]">
                      {doctor.speciality}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {openSlots.map((slot) => {
                      const isSelected = selected?.slot.id === slot.id;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => handleOpenSlot(doctor, slot)}
                          className={`min-h-[44px] rounded-full px-3 text-xs font-medium tabular-nums transition-colors lg:min-h-[36px] ${
                            isSelected
                              ? "bg-[#3A86F5] text-white"
                              : "bg-white/75 text-[#26222E] ring-1 ring-black/[0.08] hover:bg-[#3A86F5]/10 hover:text-[#3A86F5] hover:ring-[#3A86F5]/30"
                          }`}
                        >
                          {formatSlotTime(slot.time)}
                        </button>
                      );
                    })}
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
