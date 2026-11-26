# Voice Pipeline

I built this voice pipeline with Pipecat and FastAPI so callers can talk naturally to the clinic assistant right from the browser while watching the clinic schedule update in real time.

When you speak into the browser mic, your audio is streamed over a SmallWebRTC connection (`POST /api/offer`) to the FastAPI backend. Silero VAD listens to the incoming audio stream and detects when you start and stop speaking, handling turn-taking and interruptions cleanly.

Once speech is detected, ElevenLabs STT transcribes your audio into text. That transcript is passed to Google Gemini (`gemini-3.5-flash-lite` via `GoogleLLMService`), which decides how to respond and when to call appointment tools (`check_doctor_availability`, `book_appointment`, and `cancel_appointment`). Before booking or cancelling, the assistant always reads your spoken phone number back digit by digit and waits for an explicit "yes" confirmation.

Gemini's reply is sent to ElevenLabs TTS to synthesize natural speech, which streams back over SmallWebRTC to play through your browser audio. At the same time, an SSE stream (`GET /events`) pushes live `transcript`, `appointment_booked`, and `appointment_cancelled` events from the backend to the Next.js dashboard so the conversation and schedule stay in sync.
