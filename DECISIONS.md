# Architectural & Implementation Decisions

1. **Monorepo Structure**: `/backend` (Python, FastAPI, Pipecat) and `/frontend` (Next.js, TypeScript, Tailwind CSS).
2. **Data Storage**: SQLite (`backend/data/appointments.db`, seeded automatically on startup if empty) or deterministic JSON+SQLite store so appointments persist across requests while remaining easy to reset in tests.
3. **Real-time Event Stream**: Server-Sent Events (`GET /events`) on the FastAPI backend pushing JSON events (`transcript`, `appointment_booked`, `appointment_cancelled`) to the frontend, plus WebRTC signaling endpoint (`POST /api/offer` / SmallWebRTC) for live voice calls.
4. **Frontend Aesthetic**: Clean clinical editorial design — warm alabaster/off-white background (`#FAFAF8`), deep ink (`#14181F`), single teal accent (`#0F766E`), deliberate type pairing (`Instrument Serif` or `Fraunces` for headings + `Plus Jakarta Sans` / `IBM Plex Mono` for tabular slots/phone numbers), generous whitespace, zero purple gradients.
5. **Phone Read-back Rule**: Enforced both in the Gemini system prompt and via tool descriptions/state so the assistant always reads the spoken phone number back digit-by-digit and obtains an explicit "yes" confirmation before calling `book_appointment` or `cancel_appointment`.
6. **Gemini Model (`gemini-3.5-flash-lite`)**: Chosen because `gemini-2.5-flash` returned 404 for new users and `gemini-3.5-flash-lite` provided reliable low-latency responses.
7. **Frontend Build (`next build --webpack` / `next dev --webpack`)**: Used because Turbopack panicked in Next.js 16.4.6 on Node 26.
