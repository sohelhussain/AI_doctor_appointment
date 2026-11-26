import type { Appointment, Doctor } from "@/types/clinic";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

export async function fetchDoctors(): Promise<Doctor[] | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/doctors`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { doctors?: Doctor[] };
    return Array.isArray(data.doctors) ? data.doctors : [];
  } catch {
    return null;
  }
}

export async function fetchAppointments(): Promise<Appointment[] | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/appointments`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { appointments?: Appointment[] };
    return Array.isArray(data.appointments) ? data.appointments : [];
  } catch {
    return null;
  }
}

export interface WebRTCOfferPayload {
  sdp: string;
  type: RTCSdpType;
}

export interface WebRTCOfferResponse {
  sdp: string;
  type: RTCSdpType;
  pc_id?: string;
}

export async function sendWebRTCOffer(
  payload: WebRTCOfferPayload
): Promise<WebRTCOfferResponse> {
  const res = await fetch(`${API_BASE_URL}/api/offer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Signaling failed (${res.status})`);
  }
  return (await res.json()) as WebRTCOfferResponse;
}

export interface IceCandidatePayload {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
}

export async function sendIceCandidates(
  pcId: string,
  candidates: IceCandidatePayload[]
): Promise<void> {
  if (!candidates.length) return;
  await fetch(`${API_BASE_URL}/api/offer`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pc_id: pcId, candidates }),
  });
}
