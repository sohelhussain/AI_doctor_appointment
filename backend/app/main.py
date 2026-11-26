"""FastAPI server exposing clinic state, SSE events, and SmallWebRTC signaling."""

from __future__ import annotations

import json
import os
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection
from pipecat.transports.smallwebrtc.request_handler import (
    SmallWebRTCPatchRequest,
    SmallWebRTCRequest,
    SmallWebRTCRequestHandler,
)
from sse_starlette.sse import EventSourceResponse

from app.events import event_bus
from app.store import store
from app.tools import (
    book_appointment,
    cancel_appointment,
    check_doctor_availability,
)
from app.voice_pipeline import SYSTEM_PROMPT, run_voice_bot

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

small_webrtc_handler = SmallWebRTCRequestHandler()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Manage startup and shutdown lifecycle for WebRTC connections."""
    yield
    await small_webrtc_handler.close()


app = FastAPI(title="Meridian Health Clinic Voice Assistant", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict[str, str]:
    """Health check endpoint."""
    return {"status": "ok"}


@app.get("/doctors")
async def get_doctors() -> dict[str, Any]:
    """Return all doctors and their appointment slots."""
    return {"doctors": store.get_doctors()}


@app.get("/appointments")
async def get_appointments() -> dict[str, Any]:
    """Return all appointments ordered by most recent first."""
    return {"appointments": store.get_appointments()}


class BookAppointmentRequest(BaseModel):
    doctor_id: str
    slot_id: str
    patient_name: str
    phone_number: str


@app.post("/appointments")
async def create_appointment(payload: BookAppointmentRequest) -> dict[str, Any]:
    """Book an appointment directly from the dashboard."""
    result = book_appointment(
        doctor_id=payload.doctor_id,
        slot_id=payload.slot_id,
        patient_name=payload.patient_name.strip(),
        phone_number=payload.phone_number.strip(),
    )
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error", "Booking failed"))
    return result


class ChatRequest(BaseModel):
    message: str
    session_id: str | None = None


_chat_histories: dict[str, list[types.Content]] = {}


@app.post("/api/chat")
async def chat_turn(payload: ChatRequest) -> dict[str, Any]:
    """Text-mode fallback turn using the same Gemini LLM and clinic tools."""
    text = payload.message.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    session_id = payload.session_id or "default"
    history = _chat_histories.setdefault(session_id, [])

    await event_bus.publish(
        "transcript",
        {
            "id": f"tr-{uuid.uuid4().hex[:8]}",
            "speaker": "user",
            "text": text,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    )

    api_key = os.environ.get("GEMINI_API_KEY", "")
    client = genai.Client(api_key=api_key)
    history.append(types.Content(role="user", parts=[types.Part.from_text(text=text)]))

    tool_map = {
        "check_doctor_availability": check_doctor_availability,
        "book_appointment": book_appointment,
        "cancel_appointment": cancel_appointment,
    }

    config = types.GenerateContentConfig(
        system_instruction=SYSTEM_PROMPT,
        tools=[check_doctor_availability, book_appointment, cancel_appointment],
        temperature=0.4,
    )

    response = client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=history,
        config=config,
    )

    # Handle any function calls
    for _ in range(4):
        candidate = response.candidates[0] if response.candidates else None
        parts = candidate.content.parts if candidate and candidate.content else []
        fn_calls = [p.function_call for p in parts if p.function_call]
        if not fn_calls:
            break
        history.append(candidate.content)
        fn_response_parts = []
        for fc in fn_calls:
            fn = tool_map.get(fc.name)
            args = dict(fc.args) if fc.args else {}
            res = fn(**args) if fn else {"error": f"Unknown tool: {fc.name}"}
            fn_response_parts.append(
                types.Part.from_function_response(name=fc.name, response=res)
            )
        history.append(types.Content(role="user", parts=fn_response_parts))
        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=history,
            config=config,
        )

    reply_text = (response.text or "").strip() or "How else can I help you?"
    if response.candidates and response.candidates[0].content:
        history.append(response.candidates[0].content)

    await event_bus.publish(
        "transcript",
        {
            "id": f"tr-{uuid.uuid4().hex[:8]}",
            "speaker": "agent",
            "text": reply_text,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    )
    return {"reply": reply_text, "session_id": session_id}


@app.get("/events")
async def stream_events(request: Request) -> EventSourceResponse:
    """Stream real-time clinic and transcript events via Server-Sent Events."""

    async def event_generator():
        async for event in event_bus.subscribe():
            if await request.is_disconnected():
                break
            yield {
                "event": event["event"],
                "data": json.dumps(event["data"]),
            }

    return EventSourceResponse(event_generator())


@app.post("/api/offer")
async def webrtc_offer(request: Request, background_tasks: BackgroundTasks) -> dict[str, str] | None:
    """Handle incoming SmallWebRTC SDP offer and launch the voice bot."""
    payload = await request.json()
    webrtc_request = SmallWebRTCRequest.from_dict(payload)

    async def on_connection(connection: SmallWebRTCConnection) -> None:
        background_tasks.add_task(run_voice_bot, connection)

    return await small_webrtc_handler.handle_web_request(
        request=webrtc_request,
        webrtc_connection_callback=on_connection,
    )


@app.patch("/api/offer")
async def webrtc_ice_patch(request: SmallWebRTCPatchRequest) -> dict[str, str]:
    """Handle trickled ICE candidates for an existing SmallWebRTC connection."""
    await small_webrtc_handler.handle_patch_request(request)
    return {"status": "ok"}
