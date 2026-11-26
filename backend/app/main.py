"""FastAPI server exposing clinic state, SSE events, and SmallWebRTC signaling."""

from __future__ import annotations

import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection
from pipecat.transports.smallwebrtc.request_handler import (
    SmallWebRTCPatchRequest,
    SmallWebRTCRequest,
    SmallWebRTCRequestHandler,
)
from sse_starlette.sse import EventSourceResponse

from app.events import event_bus
from app.store import store
from app.voice_pipeline import run_voice_bot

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
