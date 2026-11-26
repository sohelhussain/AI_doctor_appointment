export interface Slot {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  is_booked: boolean;
}

export interface Doctor {
  id: string;
  name: string;
  speciality: string;
  bio: string;
  slots: Slot[];
}

export interface Appointment {
  id: string;
  doctor_id: string;
  doctor_name: string;
  speciality: string;
  slot_id: string;
  date: string;
  time: string;
  patient_name: string;
  phone_number: string;
  status: "booked" | "cancelled";
  created_at: string;
  updated_at: string;
}

export interface TranscriptEntry {
  id: string;
  speaker: "user" | "agent";
  text: string;
  timestamp: string;
}

export type ConnectionStatus = "live" | "connecting" | "offline";

export type CallState = "idle" | "connecting" | "connected" | "ended";
