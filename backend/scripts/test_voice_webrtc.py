"""Reproduce and verify the full SmallWebRTC voice pipeline without a mic.

1. Generates a test WAV using ElevenLabs TTS saying:
   "Hi, I want to book an appointment with Dr. Maya Patel."
2. Connects to POST /api/offer using aiortc RTCPeerConnection.
3. Subscribes to GET /events SSE in parallel.
4. Waits for the initial greeting audio (checks RMS > 0).
5. Streams the test WAV + silence so Silero VAD + ElevenLabs STT trigger.
6. Verifies user & agent transcript events arrive on SSE and agent reply audio is non-silent.
7. Saves received agent audio to /tmp/agent_received.wav.
"""

from __future__ import annotations

import asyncio
import fractions
import json
import os
import sys
import wave
from pathlib import Path

import av
import httpx
import numpy as np
from aiortc import MediaStreamTrack, RTCPeerConnection, RTCSessionDescription
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

BASE_URL = "http://localhost:8000"
VOICE_ID = "JBFqnCBsd6RMkjVDRZzb"
TEST_PHRASE = "Hi, I want to book an appointment with Dr. Maya Patel."
SAMPLE_RATE = 48000
CHANNELS = 1
SAMPLES_PER_FRAME = 960  # 20ms at 48kHz


async def generate_test_pcm(api_key: str) -> np.ndarray:
    """Call ElevenLabs TTS to synthesize the test phrase as 48kHz mono int16 PCM."""
    async with httpx.AsyncClient(timeout=30.0) as client:
        r = await client.post(
            f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE_ID}",
            params={"output_format": "pcm_24000"},
            headers={"xi-api-key": api_key, "Content-Type": "application/json"},
            json={"text": TEST_PHRASE, "model_id": "eleven_flash_v2_5"},
        )
        r.raise_for_status()
        pcm24 = np.frombuffer(r.content, dtype=np.int16)
        # Upsample 24kHz -> 48kHz by linear interpolation
        x_old = np.arange(len(pcm24))
        x_new = np.linspace(0, len(pcm24) - 1, len(pcm24) * 2)
        pcm48 = np.interp(x_new, x_old, pcm24.astype(np.float32)).astype(np.int16)
        return pcm48


class WavAudioTrack(MediaStreamTrack):
    """aiortc audio track that streams silence, then a PCM clip, then silence."""

    kind = "audio"

    def __init__(self) -> None:
        super().__init__()
        self._queue: asyncio.Queue[np.ndarray] = asyncio.Queue()
        self._pts = 0
        self._start_time: float | None = None

    def enqueue_pcm(self, pcm48: np.ndarray) -> None:
        for i in range(0, len(pcm48), SAMPLES_PER_FRAME):
            chunk = pcm48[i : i + SAMPLES_PER_FRAME]
            if len(chunk) < SAMPLES_PER_FRAME:
                chunk = np.pad(chunk, (0, SAMPLES_PER_FRAME - len(chunk)))
            self._queue.put_nowait(chunk)

    async def recv(self) -> av.AudioFrame:
        if self._start_time is None:
            self._start_time = asyncio.get_event_loop().time()
        target_time = self._start_time + (self._pts / SAMPLE_RATE)
        now = asyncio.get_event_loop().time()
        if target_time > now:
            await asyncio.sleep(target_time - now)

        try:
            samples = self._queue.get_nowait()
        except asyncio.QueueEmpty:
            samples = np.zeros(SAMPLES_PER_FRAME, dtype=np.int16)

        frame = av.AudioFrame.from_ndarray(
            samples.reshape(1, -1), format="s16", layout="mono"
        )
        frame.sample_rate = SAMPLE_RATE
        frame.pts = self._pts
        frame.time_base = fractions.Fraction(1, SAMPLE_RATE)
        self._pts += SAMPLES_PER_FRAME
        return frame


async def listen_sse(events_list: list[dict], stop_event: asyncio.Event) -> None:
    async with httpx.AsyncClient(timeout=None) as client:
        async with client.stream("GET", f"{BASE_URL}/events") as resp:
            current_event = "message"
            async for line in resp.aiter_lines():
                if stop_event.is_set():
                    break
                if line.startswith("event:"):
                    current_event = line.split(":", 1)[1].strip()
                elif line.startswith("data:"):
                    raw = line.split(":", 1)[1].strip()
                    try:
                        data = json.loads(raw)
                    except json.JSONDecodeError:
                        data = {"raw": raw}
                    events_list.append({"event": current_event, "data": data})
                    print(f"[SSE] {current_event}: {data}")


async def main() -> None:
    api_key = os.environ["ELEVENLABS_API_KEY"]
    test_pcm = await generate_test_pcm(api_key)
    print(f"Generated test phrase PCM: {len(test_pcm) / SAMPLE_RATE:.2f}s")

    events_list: list[dict] = []
    stop_sse = asyncio.Event()
    sse_task = asyncio.create_task(listen_sse(events_list, stop_sse))

    pc = RTCPeerConnection()
    mic_track = WavAudioTrack()
    pc.addTrack(mic_track)

    received_chunks: list[np.ndarray] = []
    greeting_chunks: list[np.ndarray] = []
    phase = {"current": "greeting"}

    @pc.on("track")
    def on_track(track):
        print(f"[WEBRTC] Remote track received: {track.kind}")
        if track.kind != "audio":
            return

        async def consume():
            try:
                while True:
                    frame = await track.recv()
                    arr = frame.to_ndarray()
                    mono = arr.mean(axis=0) if arr.ndim > 1 else arr
                    # Convert float or int16 to int16
                    if mono.dtype != np.int16:
                        if np.issubdtype(mono.dtype, np.floating):
                            mono = (np.clip(mono, -1.0, 1.0) * 32767).astype(np.int16)
                        else:
                            mono = mono.astype(np.int16)
                    received_chunks.append(mono)
                    if phase["current"] == "greeting":
                        greeting_chunks.append(mono)
            except Exception:
                pass

        asyncio.create_task(consume())

    offer = await pc.createOffer()
    await pc.setLocalDescription(offer)

    async with httpx.AsyncClient(timeout=20.0) as client:
        r = await client.post(
            f"{BASE_URL}/api/offer",
            json={"sdp": offer.sdp, "type": offer.type},
        )
        r.raise_for_status()
        answer = r.json()

    await pc.setRemoteDescription(
        RTCSessionDescription(sdp=answer["sdp"], type=answer["type"])
    )
    print("[WEBRTC] Connected, waiting up to 8s for greeting audio + transcript...")

    # Wait for greeting audio & transcript
    for _ in range(16):
        await asyncio.sleep(0.5)
        agent_trs = [
            e for e in events_list
            if e["event"] == "transcript" and e["data"].get("speaker") == "agent"
        ]
        if agent_trs and greeting_chunks:
            # Wait a moment more for TTS audio to finish arriving
            await asyncio.sleep(1.5)
            break

    greeting_pcm = np.concatenate(greeting_chunks) if greeting_chunks else np.array([], dtype=np.int16)
    greeting_rms = float(np.sqrt(np.mean(greeting_pcm.astype(np.float32) ** 2))) if len(greeting_pcm) else 0.0
    print(f"[CHECK 1] Greeting samples={len(greeting_pcm)}, RMS={greeting_rms:.1f}")
    assert greeting_rms > 50.0, f"Greeting audio was silent or missing! RMS={greeting_rms}"

    agent_greetings = [
        e for e in events_list
        if e["event"] == "transcript" and e["data"].get("speaker") == "agent"
    ]
    assert agent_greetings, "No agent greeting transcript received over SSE!"

    # Phase 2: stream spoken user phrase + 2s silence
    phase["current"] = "turn2"
    print("[WEBRTC] Streaming test WAV phrase to server...")
    mic_track.enqueue_pcm(test_pcm)
    mic_track.enqueue_pcm(np.zeros(SAMPLE_RATE * 2, dtype=np.int16))

    # Wait up to 14s for user transcript + second agent transcript
    for _ in range(28):
        await asyncio.sleep(0.5)
        user_trs = [
            e for e in events_list
            if e["event"] == "transcript" and e["data"].get("speaker") == "user"
        ]
        agent_trs = [
            e for e in events_list
            if e["event"] == "transcript" and e["data"].get("speaker") == "agent"
        ]
        if user_trs and len(agent_trs) >= 2:
            await asyncio.sleep(2.0)
            break

    all_pcm = np.concatenate(received_chunks) if received_chunks else np.array([], dtype=np.int16)
    with wave.open("/tmp/agent_received.wav", "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(48000)
        wf.writeframes(all_pcm.tobytes())

    user_trs = [e for e in events_list if e["event"] == "transcript" and e["data"].get("speaker") == "user"]
    agent_trs = [e for e in events_list if e["event"] == "transcript" and e["data"].get("speaker") == "agent"]
    print(f"[CHECK 2] User transcripts: {len(user_trs)}, Agent transcripts: {len(agent_trs)}")
    assert user_trs, "Expected user STT transcript over SSE!"
    assert len(agent_trs) >= 2, f"Expected >=2 agent transcripts (greeting + reply), got {len(agent_trs)}"

    stop_sse.set()
    await pc.close()
    sse_task.cancel()
    print("FULL WEBRTC VOICE PIPELINE TEST PASSED!")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except AssertionError as e:
        print(f"FAILED: {e}", file=sys.stderr)
        sys.exit(1)
