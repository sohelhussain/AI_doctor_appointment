"""FastAPI server exposing clinic state, SSE events, and SmallWebRTC signaling."""

from __future__ import annotations

import asyncio
import json
import logging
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
    IceCandidate,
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
from app.voice_pipeline import get_system_prompt, run_voice_bot

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

logger = logging.getLogger(__name__)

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

CHAT_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.8-flash",
]
_PHONE_CONFIRM_ERROR = (
    "Read the phone number back digit-by-digit and get explicit 'yes' confirmation "
    "from the caller first."
)


def _is_transient_gemini_error(exc: Exception) -> bool:
    """Return True for transient 503/504 Gemini API errors worth retrying."""
    code = getattr(exc, "code", None)
    if code in (503, 504):
        return True
    msg = str(exc).upper()
    return "503" in msg or "504" in msg or "UNAVAILABLE" in msg


async def _generate_with_fallback(
    client: genai.Client,
    contents: list[types.Content],
    config: types.GenerateContentConfig,
) -> Any:
    """Call Gemini generate_content with 503/504 retry and model fallback."""
    last_exc: Exception | None = None
    for model in CHAT_MODELS:
        for attempt in range(2):
            try:
                return await asyncio.to_thread(
                    client.models.generate_content,
                    model=model,
                    contents=contents,
                    config=config,
                )
            except Exception as exc:
                last_exc = exc
                logger.error(
                    "Gemini error on model=%s (attempt %d/2): %s",
                    model,
                    attempt + 1,
                    exc,
                )
                if _is_transient_gemini_error(exc) and attempt == 0:
                    await asyncio.sleep(0.6)
                    continue
                break
    assert last_exc is not None
    raise last_exc


def chat_book_appointment(
    doctor_id: str,
    slot_id: str,
    patient_name: str,
    phone_number: str,
    phone_confirmed: bool,
) -> dict[str, Any]:
    """Book an appointment for a patient with a doctor in a specific slot.

    IMPORTANT: `phone_confirmed` MUST be True ONLY after reading the phone number
    back digit-by-digit and receiving an explicit "yes" from the caller.
    """
    if not phone_confirmed:
        return {"success": False, "error": _PHONE_CONFIRM_ERROR}
    return book_appointment(
        doctor_id=doctor_id,
        slot_id=slot_id,
        patient_name=patient_name,
        phone_number=phone_number,
    )


def chat_cancel_appointment(
    phone_number: str,
    phone_confirmed: bool,
) -> dict[str, Any]:
    """Cancel the most recent active appointment for a patient's phone number.

    IMPORTANT: `phone_confirmed` MUST be True ONLY after reading the phone number
    back digit-by-digit and receiving an explicit "yes" from the caller.
    """
    if not phone_confirmed:
        return {"success": False, "error": _PHONE_CONFIRM_ERROR}
    return cancel_appointment(phone_number=phone_number)


@app.post("/api/chat")
async def chat_turn(payload: ChatRequest) -> dict[str, Any]:
    """Text-mode fallback turn using the same Gemini LLM and clinic tools."""
    text = payload.message.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    session_id = payload.session_id or "default"
    logger.info("POST /api/chat session=%s message=%r", session_id, text)
    history = _chat_histories.setdefault(session_id, [])
    history_len_before = len(history)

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
        "chat_book_appointment": chat_book_appointment,
        "chat_cancel_appointment": chat_cancel_appointment,
    }

    config = types.GenerateContentConfig(
        system_instruction=get_system_prompt(),
        tools=[check_doctor_availability, chat_book_appointment, chat_cancel_appointment],
        temperature=0.4,
    )

    try:
        response = await _generate_with_fallback(client, history, config)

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
                logger.info("Chat tool call session=%s: %s(%s)", session_id, fc.name, args)
                res = fn(**args) if fn else {"error": f"Unknown tool: {fc.name}"}
                logger.info("Chat tool result session=%s: %s -> %s", session_id, fc.name, res)
                fn_response_parts.append(
                    types.Part.from_function_response(name=fc.name, response=res)
                )
            history.append(types.Content(role="user", parts=fn_response_parts))
            response = await _generate_with_fallback(client, history, config)

        reply_text = (response.text or "").strip() or "How else can I help you?"
        if response.candidates and response.candidates[0].content:
            history.append(response.candidates[0].content)
    except HTTPException:
        del history[history_len_before:]
        raise
    except Exception as exc:
        del history[history_len_before:]
        logger.error("POST /api/chat failed for session=%s: %s", session_id, exc)
        err_msg = "Assistant temporarily unavailable. Please try again."
        await event_bus.publish("error", {"message": err_msg})
        raise HTTPException(status_code=502, detail=err_msg) from exc

    logger.info("Chat reply session=%s: %r", session_id, reply_text)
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
async def webrtc_ice_patch(request: Request) -> dict[str, str]:
    """Handle trickled ICE candidates for an existing SmallWebRTC connection."""
    payload = await request.json()
    pc_id = payload.get("pc_id")
    if not pc_id:
        raise HTTPException(status_code=400, detail="Missing pc_id")

    raw_candidates = payload.get("candidates") or []
    candidates: list[IceCandidate] = []
    for item in raw_candidates:
        sdp_mid = item["sdp_mid"] if "sdp_mid" in item else item.get("sdpMid", "")
        sdp_mline_index = (
            item["sdp_mline_index"]
            if "sdp_mline_index" in item
            else item.get("sdpMLineIndex", 0)
        )
        candidates.append(
            IceCandidate(
                candidate=item["candidate"],
                sdp_mid=sdp_mid,
                sdp_mline_index=int(sdp_mline_index),
            )
        )

    patch_request = SmallWebRTCPatchRequest(pc_id=pc_id, candidates=candidates)
    await small_webrtc_handler.handle_patch_request(patch_request)
    return {"status": "ok"}
