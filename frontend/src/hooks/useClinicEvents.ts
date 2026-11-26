"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE_URL, fetchAppointments, fetchDoctors } from "@/lib/api";
import type {
  Appointment,
  ConnectionStatus,
  Doctor,
  TranscriptEntry,
} from "@/types/clinic";

interface UseClinicEventsResult {
  doctors: Doctor[];
  appointments: Appointment[];
  transcript: TranscriptEntry[];
  connectionStatus: ConnectionStatus;
  sseError: string | null;
  highlightedIds: Set<string>;
  lastBookedAppointment: Appointment | null;
  clearLastBookedAppointment: () => void;
  refreshData: () => Promise<boolean>;
}

export function useClinicEvents(isCallActive: boolean): UseClinicEventsResult {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("connecting");
  const [sseError, setSseError] = useState<string | null>(null);
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
  const [lastBookedAppointment, setLastBookedAppointment] =
    useState<Appointment | null>(null);

  const isCallActiveRef = useRef(isCallActive);
  useEffect(() => {
    isCallActiveRef.current = isCallActive;
  }, [isCallActive]);

  const highlightTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const triggerHighlight = useCallback((appointmentId: string) => {
    const existing = highlightTimersRef.current.get(appointmentId);
    if (existing) clearTimeout(existing);

    setHighlightedIds((prev) => {
      const next = new Set(prev);
      next.add(appointmentId);
      return next;
    });

    const timer = setTimeout(() => {
      setHighlightedIds((prev) => {
        const next = new Set(prev);
        next.delete(appointmentId);
        return next;
      });
      highlightTimersRef.current.delete(appointmentId);
    }, 4000);

    highlightTimersRef.current.set(appointmentId, timer);
  }, []);

  const refreshData = useCallback(async (): Promise<boolean> => {
    const [docs, appts] = await Promise.all([
      fetchDoctors(),
      fetchAppointments(),
    ]);
    if (docs === null || appts === null) {
      return false;
    }
    setDoctors(docs);
    setAppointments(appts);
    return true;
  }, []);

  const upsertAppointment = useCallback((incoming: Appointment) => {
    setAppointments((prev) => {
      const index = prev.findIndex((a) => a.id === incoming.id);
      if (index === -1) {
        return [incoming, ...prev];
      }
      const updated = [...prev];
      updated[index] = incoming;
      return updated;
    });
  }, []);

  const clearLastBookedAppointment = useCallback(() => {
    setLastBookedAppointment(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelayMs = 4000;

    const connectSSE = () => {
      if (cancelled || typeof EventSource === "undefined") return;
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }

      const es = new EventSource(`${API_BASE_URL}/events`);
      eventSource = es;

      es.onopen = () => {
        if (cancelled) return;
        retryDelayMs = 4000;
        setSseError(null);
        setConnectionStatus("live");
        console.info("[SSE]", "open");
      };

      es.addEventListener("transcript", (event: MessageEvent) => {
        if (cancelled) return;
        try {
          const raw = JSON.parse(event.data) as {
            id?: string;
            speaker?: "user" | "agent";
            role?: "user" | "assistant" | "agent";
            text?: string;
            timestamp?: string;
          };
          console.info("[SSE]", "transcript", raw);
          if (!raw?.text) return;

          const speaker: "user" | "agent" =
            raw.speaker === "user" || raw.speaker === "agent"
              ? raw.speaker
              : raw.role === "user"
                ? "user"
                : "agent";

          const entry: TranscriptEntry = {
            id:
              raw.id ||
              `transcript-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            speaker,
            text: raw.text,
            timestamp: raw.timestamp || new Date().toISOString(),
          };

          setTranscript((prev) => {
            if (prev.some((item) => item.id === entry.id)) return prev;
            return [...prev, entry];
          });
        } catch {
          // Ignore malformed event payloads
        }
      });

      es.addEventListener("appointment_booked", (event: MessageEvent) => {
        if (cancelled) return;
        try {
          const payload = JSON.parse(event.data) as {
            appointment?: Appointment;
          };
          console.info("[SSE]", "appointment_booked", payload);
          if (payload.appointment) {
            upsertAppointment(payload.appointment);
            triggerHighlight(payload.appointment.id);
            if (isCallActiveRef.current) {
              setLastBookedAppointment(payload.appointment);
            }
          }
          void refreshData();
        } catch {
          // Ignore malformed event payloads
        }
      });

      es.addEventListener("appointment_cancelled", (event: MessageEvent) => {
        if (cancelled) return;
        try {
          const payload = JSON.parse(event.data) as {
            appointment?: Appointment;
          };
          console.info("[SSE]", "appointment_cancelled", payload);
          if (payload.appointment) {
            upsertAppointment(payload.appointment);
            triggerHighlight(payload.appointment.id);
          }
          void refreshData();
        } catch {
          // Ignore malformed event payloads
        }
      });

      es.addEventListener("error", (event: Event) => {
        if (cancelled) return;
        if ("data" in event && typeof (event as MessageEvent).data === "string") {
          const rawData = (event as MessageEvent).data as string;
          if (!rawData) return;
          try {
            const payload = JSON.parse(rawData) as { message?: string };
            console.info("[SSE]", "error", payload);
            setSseError(payload.message || "Clinic event stream reported an error.");
          } catch {
            console.info("[SSE]", "error", rawData);
            setSseError("Clinic event stream reported an error.");
          }
        }
      });

      es.onerror = () => {
        if (cancelled) return;
        es.close();
        eventSource = null;
        setConnectionStatus("offline");
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (cancelled || reconnectTimer) return;
      reconnectTimer = setTimeout(async () => {
        reconnectTimer = null;
        if (cancelled) return;
        const ok = await refreshData();
        if (ok && !cancelled) {
          connectSSE();
        } else if (!cancelled) {
          retryDelayMs = Math.min(retryDelayMs * 1.5, 30000);
          scheduleReconnect();
        }
      }, retryDelayMs);
    };

    const init = async () => {
      const ok = await refreshData();
      if (cancelled) return;
      if (ok) {
        connectSSE();
      } else {
        setConnectionStatus("offline");
        scheduleReconnect();
      }
    };

    void init();

    const timers = highlightTimersRef.current;

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (eventSource) eventSource.close();
      for (const t of timers.values()) {
        clearTimeout(t);
      }
      timers.clear();
    };
  }, [refreshData, triggerHighlight, upsertAppointment]);

  return {
    doctors,
    appointments,
    transcript,
    connectionStatus,
    sseError,
    highlightedIds,
    lastBookedAppointment,
    clearLastBookedAppointment,
    refreshData,
  };
}
