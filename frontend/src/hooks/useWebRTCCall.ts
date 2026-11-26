"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  sendIceCandidates,
  sendWebRTCOffer,
  type IceCandidatePayload,
} from "@/lib/api";
import { playEndCallTone, startRingTone } from "@/lib/audio";
import type { CallState } from "@/types/clinic";

interface UseWebRTCCallResult {
  callState: CallState;
  isMuted: boolean;
  elapsedSeconds: number;
  errorMessage: string | null;
  analyserNode: AnalyserNode | null;
  startCall: () => Promise<void>;
  endCall: () => void;
  toggleMute: () => void;
  resetCallState: () => void;
}

export function useWebRTCCall(): UseWebRTCCallResult {
  const [callState, setCallState] = useState<CallState>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const stopRingRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const callStateRef = useRef<CallState>("idle");

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  const stopRing = useCallback(() => {
    if (stopRingRef.current) {
      stopRingRef.current();
      stopRingRef.current = null;
    }
  }, []);

  const cleanupMedia = useCallback(() => {
    stopRing();

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }

    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }

    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
      remoteAudioRef.current.remove();
      remoteAudioRef.current = null;
    }

    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    setAnalyserNode(null);
  }, [stopRing]);

  const setupAnalyser = useCallback((stream: MediaStream) => {
    if (typeof window === "undefined") return;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;

    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        audioCtxRef.current = new Ctx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      setAnalyserNode(analyser);
    } catch {
      // Waveform gracefully degrades if AudioContext is unavailable
    }
  }, []);

  const startCall = useCallback(async () => {
    if (
      callStateRef.current === "connecting" ||
      callStateRef.current === "connected"
    ) {
      return;
    }

    cleanupMedia();
    setErrorMessage(null);
    setElapsedSeconds(0);
    setIsMuted(false);
    setCallState("connecting");

    stopRingRef.current = startRingTone();

    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        throw new Error("Microphone access is not supported in this browser.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      localStreamRef.current = stream;
      setupAnalyser(stream);

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });
      pcRef.current = pc;

      for (const track of stream.getAudioTracks()) {
        pc.addTrack(track, stream);
      }

      let pcId: string | null = null;
      const pendingCandidates: IceCandidatePayload[] = [];

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const payload: IceCandidatePayload = {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
        };
        if (pcId) {
          void sendIceCandidates(pcId, [payload]).catch(() => {});
        } else {
          pendingCandidates.push(payload);
        }
      };

      pc.ontrack = (event) => {
        const remoteStream = event.streams[0];
        if (!remoteStream) return;

        if (!remoteAudioRef.current) {
          const audio = document.createElement("audio");
          audio.autoplay = true;
          audio.setAttribute("playsinline", "true");
          audio.style.display = "none";
          document.body.appendChild(audio);
          remoteAudioRef.current = audio;
        }
        remoteAudioRef.current.srcObject = remoteStream;
        void remoteAudioRef.current.play().catch(() => {});

        // Mix remote stream into analyser so waveform reacts to both speakers
        if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
          try {
            const remoteSource =
              audioCtxRef.current.createMediaStreamSource(remoteStream);
            setAnalyserNode((current) => {
              if (current) {
                remoteSource.connect(current);
              }
              return current;
            });
          } catch {
            // Ignore if remote stream has no audio track yet
          }
        }
      };

      const markConnected = () => {
        if (callStateRef.current === "connected") return;
        stopRing();
        setCallState("connected");
        if (!timerRef.current) {
          timerRef.current = setInterval(() => {
            setElapsedSeconds((prev) => prev + 1);
          }, 1000);
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === "connected") {
          markConnected();
        } else if (
          state === "failed" ||
          state === "closed" ||
          state === "disconnected"
        ) {
          if (callStateRef.current === "connected") {
            cleanupMedia();
            playEndCallTone();
            setCallState("ended");
          }
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const answer = await sendWebRTCOffer({
        sdp: offer.sdp || "",
        type: offer.type,
      });

      pcId = answer.pc_id ?? null;
      await pc.setRemoteDescription(
        new RTCSessionDescription({
          sdp: answer.sdp,
          type: answer.type,
        })
      );

      if (pcId && pendingCandidates.length > 0) {
        const toSend = pendingCandidates.splice(0, pendingCandidates.length);
        void sendIceCandidates(pcId, toSend).catch(() => {});
      }

      // If ICE is already connected or completes quickly, ensure connected state
      if (pc.connectionState === "connected") {
        markConnected();
      }
    } catch (err) {
      cleanupMedia();
      const isPermissionDenied =
        (err instanceof DOMException &&
          (err.name === "NotAllowedError" ||
            err.name === "PermissionDeniedError")) ||
        (err instanceof Error &&
          err.message.toLowerCase().includes("permission denied"));

      const message = isPermissionDenied
        ? "Microphone access was blocked by this browser tab. Allow microphone access in your browser settings (or open http://localhost:3000 in Chrome/Safari), or type a message below to chat with the receptionist."
        : err instanceof Error
          ? err.message
          : "Unable to connect to Meridian Reception.";
      setErrorMessage(message);
      setCallState("ended");
    }
  }, [cleanupMedia, setupAnalyser, stopRing]);

  const endCall = useCallback(() => {
    if (
      callStateRef.current === "idle" ||
      callStateRef.current === "ended"
    ) {
      return;
    }
    cleanupMedia();
    playEndCallTone();
    setCallState("ended");
  }, [cleanupMedia]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    setIsMuted((prev) => {
      const next = !prev;
      for (const track of localStreamRef.current?.getAudioTracks() || []) {
        track.enabled = !next;
      }
      return next;
    });
  }, []);

  const resetCallState = useCallback(() => {
    if (
      callStateRef.current === "connecting" ||
      callStateRef.current === "connected"
    ) {
      return;
    }
    setErrorMessage(null);
    setElapsedSeconds(0);
    setCallState("idle");
  }, []);

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, [cleanupMedia]);

  return {
    callState,
    isMuted,
    elapsedSeconds,
    errorMessage,
    analyserNode,
    startCall,
    endCall,
    toggleMute,
    resetCallState,
  };
}
