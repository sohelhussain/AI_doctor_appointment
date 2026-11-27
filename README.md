# Voice AI Doctor Appointment Assistant

<p align="center">
  <a href="https://youtu.be/EFkml-25AxI?si=3-jNlADgBHqdMuOS" target="_blank" rel="noopener noreferrer">
    <img src="https://img.youtube.com/vi/EFkml-25AxI/hqdefault.jpg" alt="Watch the Meridian Health Voice AI walkthrough on YouTube" width="640" />
  </a>
</p>
<p align="center">
  <a href="https://youtu.be/EFkml-25AxI?si=3-jNlADgBHqdMuOS">Watch the full walkthrough on YouTube</a>
</p>

A real-time Voice AI Doctor Appointment Assistant for **Meridian Health Clinic**, built with a Python FastAPI + Pipecat backend and a Next.js + TypeScript frontend. Callers speak directly from their browser over WebRTC to check doctor availability, book appointments, or cancel existing bookings while the clinic dashboard updates live via Server-Sent Events (SSE).

## LLM Used

- **Google Gemini (`gemini-3.5-flash-lite`)** via Pipecat's `GoogleLLMService`

## Repository Layout

- `backend/` — FastAPI server, SQLite appointment store, SSE event bus, and Pipecat voice pipeline
- `frontend/` — Next.js App Router dashboard, live transcript panel, and SmallWebRTC call interface
- `DECISIONS.md` — Key architectural and implementation decisions
- `PIPELINE.md` — Plain-English walkthrough of the end-to-end voice pipeline

## Setup

### 1. Backend (`/backend`)

Create a Python 3.12 virtual environment and install dependencies:

```bash
python3.12 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
```

### 2. Frontend (`/frontend`)

Install Node.js dependencies:

```bash
npm --prefix frontend install
```

### 3. Environment Variables

Copy `backend/.env.example` to `backend/.env` and fill in your API keys:

```bash
cp backend/.env.example backend/.env
```

Required variables in `backend/.env` (see `backend/.env.example`):

- `ELEVENLABS_API_KEY` — ElevenLabs API key for speech-to-text and text-to-speech
- `GEMINI_API_KEY` — Google Gemini API key for `gemini-3.5-flash-lite`

## Running the Servers

Start the backend and frontend in separate terminals with one command each:

- **Backend** (runs on `http://localhost:8000`):
  ```bash
  backend/.venv/bin/uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000
  ```

- **Frontend** (runs on `http://localhost:3000`):
  ```bash
  npm --prefix frontend run dev
  ```

## Running Tests

Run the appointment store and tool unit tests:

```bash
backend/.venv/bin/pytest backend/tests/test_appointments.py -v
```

Run the end-to-end text agent verification script (requires `GEMINI_API_KEY` in `backend/.env`):

```bash
backend/.venv/bin/python backend/scripts/test_text_agent.py
```
