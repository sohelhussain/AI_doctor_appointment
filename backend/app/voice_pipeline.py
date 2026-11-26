"""Pipecat voice pipeline for the Meridian Health Clinic appointment assistant."""

from __future__ import annotations

import datetime
import os
import uuid
from pathlib import Path
from typing import Literal

import aiohttp
from dotenv import load_dotenv
from loguru import logger

from pipecat.adapters.llm.schemas.function_schema import FunctionSchema
from pipecat.adapters.llm.schemas.tools_schema import ToolsSchema
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.frames.frames import (
    ErrorFrame,
    Frame,
    InterruptionFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    LLMMessagesAppendFrame,
    LLMTextFrame,
    TranscriptionFrame,
    TTSStartedFrame,
    TTSStoppedFrame,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import LLMContextAggregatorPair
from pipecat.processors.audio.vad_processor import VADProcessor
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.services.elevenlabs.stt import ElevenLabsSTTService
from pipecat.services.elevenlabs.tts import ElevenLabsTTSService
from pipecat.services.google.llm import GoogleLLMService
from pipecat.services.llm_service import FunctionCallParams
from pipecat.transports.base_transport import TransportParams
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection
from pipecat.transports.smallwebrtc.transport import SmallWebRTCTransport
from pipecat.workers.runner import WorkerRunner

from app.events import event_bus
from app.tools import book_appointment, cancel_appointment, check_doctor_availability

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

DEFAULT_ELEVENLABS_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb"

SYSTEM_PROMPT = """You are the Voice AI Doctor Appointment Assistant at Meridian Health Clinic.

Guidelines:
- Keep every reply natural, warm, and concise (1-2 short sentences max).
- Ask ONE question at a time.
- The caller is identified ONLY by the phone number they say aloud (there is no login, OTP, or caller ID).
- Never read internal IDs (like doctor_id or slot_id) aloud; refer to doctors by name, speciality, date, and time.
- CRITICAL RULE: Before calling `book_appointment` or `cancel_appointment`, you MUST read the phone number back digit by digit (for example: "Just to confirm, that's 5-5-5, 0-1-9-9 — is that right?") and get a clear "yes" from the caller. Never call `book_appointment` or `cancel_appointment` without explicit confirmation of the phone number first."""


def get_system_prompt() -> str:
    today = datetime.date.today()
    return f"{SYSTEM_PROMPT}\n- Today's date is {today.strftime('%A, %B %d, %Y')} ({today.isoformat()})."


def _utc_timestamp() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def build_tools_and_register(llm: GoogleLLMService) -> ToolsSchema:
    """Create Pipecat FunctionSchemas for appointment tools and register handlers on the LLM."""
    check_availability_schema = FunctionSchema(
        name="check_doctor_availability",
        description="Check available doctor appointment slots filtered by doctor name, speciality, or date (YYYY-MM-DD).",
        properties={
            "doctor_name": {
                "type": "string",
                "description": "Optional doctor name or partial name (e.g., 'Patel' or 'Dr. Sarah Chen').",
            },
            "speciality": {
                "type": "string",
                "description": "Optional medical speciality (e.g., 'Cardiology', 'Dermatology', 'General Practice', 'Pediatrics').",
            },
            "date": {
                "type": "string",
                "description": "Optional date filter in YYYY-MM-DD format.",
            },
        },
        required=[],
    )

    book_appointment_schema = FunctionSchema(
        name="book_appointment",
        description=(
            "Book an open appointment slot for a patient. "
            "Only call this AFTER reading the caller's phone number back digit by digit and receiving a clear 'yes'."
        ),
        properties={
            "doctor_id": {
                "type": "string",
                "description": "The doctor_id from check_doctor_availability.",
            },
            "slot_id": {
                "type": "string",
                "description": "The slot_id from check_doctor_availability.",
            },
            "patient_name": {
                "type": "string",
                "description": "Full name of the patient.",
            },
            "phone_number": {
                "type": "string",
                "description": "Confirmed phone number of the patient.",
            },
            "phone_confirmed": {
                "type": "boolean",
                "description": (
                    "Set to true ONLY after reading the phone number back digit-by-digit "
                    "and receiving an explicit 'yes' from the caller."
                ),
            },
        },
        required=["doctor_id", "slot_id", "patient_name", "phone_number", "phone_confirmed"],
    )

    cancel_appointment_schema = FunctionSchema(
        name="cancel_appointment",
        description=(
            "Cancel the most recent active appointment for a caller's phone number. "
            "Only call this AFTER reading the caller's phone number back digit by digit and receiving a clear 'yes'."
        ),
        properties={
            "phone_number": {
                "type": "string",
                "description": "Confirmed phone number of the patient.",
            },
            "phone_confirmed": {
                "type": "boolean",
                "description": (
                    "Set to true ONLY after reading the phone number back digit-by-digit "
                    "and receiving an explicit 'yes' from the caller."
                ),
            },
        },
        required=["phone_number", "phone_confirmed"],
    )

    async def handle_check_availability(params: FunctionCallParams) -> None:
        args = params.arguments or {}
        logger.info(f"Tool call check_doctor_availability args={args}")
        result = check_doctor_availability(
            doctor_name=args.get("doctor_name"),
            speciality=args.get("speciality"),
            date=args.get("date"),
        )
        logger.info(f"Tool result check_doctor_availability count={result.get('count')}")
        await params.result_callback(result)

    async def handle_book_appointment(params: FunctionCallParams) -> None:
        args = params.arguments or {}
        logger.info(f"Tool call book_appointment args={args}")
        result = book_appointment(
            doctor_id=str(args.get("doctor_id", "")),
            slot_id=str(args.get("slot_id", "")),
            patient_name=str(args.get("patient_name", "")),
            phone_number=str(args.get("phone_number", "")),
            phone_confirmed=bool(args.get("phone_confirmed", False)),
        )
        logger.info(f"Tool result book_appointment -> {result}")
        await params.result_callback(result)

    async def handle_cancel_appointment(params: FunctionCallParams) -> None:
        args = params.arguments or {}
        logger.info(f"Tool call cancel_appointment args={args}")
        result = cancel_appointment(
            phone_number=str(args.get("phone_number", "")),
            phone_confirmed=bool(args.get("phone_confirmed", False)),
        )
        logger.info(f"Tool result cancel_appointment -> {result}")
        await params.result_callback(result)

    llm.register_function("check_doctor_availability", handle_check_availability)
    llm.register_function("book_appointment", handle_book_appointment)
    llm.register_function("cancel_appointment", handle_cancel_appointment)

    return ToolsSchema(
        standard_tools=[
            check_availability_schema,
            book_appointment_schema,
            cancel_appointment_schema,
        ]
    )


class TranscriptPublisher(FrameProcessor):
    """Publishes user transcriptions and completed assistant responses to the event bus."""

    def __init__(self, role: Literal["user", "assistant"]) -> None:
        super().__init__()
        self._role = role
        self._buffer: list[str] = []

    def _flush_assistant_buffer(self) -> None:
        if not self._buffer:
            return
        text = "".join(self._buffer).strip()
        self._buffer.clear()
        if text:
            logger.info(f"Assistant transcript published: {text}")
            event_bus.publish_nowait(
                "transcript",
                {
                    "id": f"tr-{uuid.uuid4().hex[:8]}",
                    "speaker": "user" if self._role == "user" else "agent",
                    "text": text,
                    "timestamp": _utc_timestamp(),
                },
            )

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        await super().process_frame(frame, direction)

        if self._role == "user" and isinstance(frame, TranscriptionFrame):
            text = frame.text.strip()
            if text:
                logger.info(f"STT transcript received: {text}")
                event_bus.publish_nowait(
                    "transcript",
                    {
                        "id": f"tr-{uuid.uuid4().hex[:8]}",
                        "speaker": "user" if self._role == "user" else "agent",
                        "text": text,
                        "timestamp": _utc_timestamp(),
                    },
                )
        elif self._role == "assistant":
            if isinstance(frame, LLMFullResponseStartFrame):
                logger.info("LLM response started")
            elif isinstance(frame, LLMTextFrame):
                self._buffer.append(frame.text)
            elif isinstance(frame, LLMFullResponseEndFrame):
                logger.info("LLM response ended")
                self._flush_assistant_buffer()
            elif isinstance(frame, InterruptionFrame):
                logger.info("LLM response interrupted")
                self._flush_assistant_buffer()

        await self.push_frame(frame, direction)


class TTSLogger(FrameProcessor):
    """Logs TTS start and stop lifecycle frames."""

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        await super().process_frame(frame, direction)
        if isinstance(frame, TTSStartedFrame):
            logger.info("TTS started")
        elif isinstance(frame, TTSStoppedFrame):
            logger.info("TTS stopped")
        await self.push_frame(frame, direction)


async def run_voice_bot(webrtc_connection: SmallWebRTCConnection) -> None:
    """Run the Pipecat voice appointment assistant for a SmallWebRTC connection."""
    load_dotenv(Path(__file__).resolve().parent.parent / ".env")

    elevenlabs_api_key = os.getenv("ELEVENLABS_API_KEY")
    gemini_api_key = os.getenv("GEMINI_API_KEY")
    if not elevenlabs_api_key or not gemini_api_key:
        raise RuntimeError("ELEVENLABS_API_KEY and GEMINI_API_KEY must be set in backend/.env")

    voice_id = os.getenv("ELEVENLABS_VOICE_ID", DEFAULT_ELEVENLABS_VOICE_ID)

    async with aiohttp.ClientSession() as aiohttp_session:
        transport = SmallWebRTCTransport(
            webrtc_connection=webrtc_connection,
            params=TransportParams(
                audio_in_enabled=True,
                audio_out_enabled=True,
            ),
        )

        stt = ElevenLabsSTTService(
            api_key=elevenlabs_api_key,
            aiohttp_session=aiohttp_session,
        )

        llm = GoogleLLMService(
            api_key=gemini_api_key,
            settings=GoogleLLMService.Settings(model="gemini-3.5-flash-lite"),
        )

        tts = ElevenLabsTTSService(
            api_key=elevenlabs_api_key,
            settings=ElevenLabsTTSService.Settings(
                voice=voice_id,
                model="eleven_flash_v2_5",
            ),
        )

        tools = build_tools_and_register(llm)
        context = LLMContext(
            messages=[{"role": "system", "content": get_system_prompt()}],
            tools=tools,
        )
        context_aggregator = LLMContextAggregatorPair(context)

        pipeline = Pipeline(
            [
                transport.input(),
                VADProcessor(vad_analyzer=SileroVADAnalyzer()),
                stt,
                TranscriptPublisher("user"),
                context_aggregator.user(),
                llm,
                TranscriptPublisher("assistant"),
                tts,
                TTSLogger(),
                transport.output(),
                context_aggregator.assistant(),
            ]
        )

        worker = PipelineWorker(
            pipeline,
            params=PipelineParams(enable_metrics=True, enable_usage_metrics=True),
        )

        @worker.event_handler("on_pipeline_error")
        async def on_pipeline_error(worker_obj, frame: ErrorFrame) -> None:
            logger.warning(f"Pipeline error: {frame.error}")
            event_bus.publish_nowait("error", {"message": str(frame.error)})

        @transport.event_handler("on_client_connected")
        async def on_client_connected(transport_obj, client) -> None:
            logger.info(f"Voice client connected: {transport_obj.get_client_id(client)}")
            await worker.queue_frames(
                [
                    LLMMessagesAppendFrame(
                        messages=[
                            {
                                "role": "user",
                                "content": "The caller just connected. Greet them warmly as Meridian Health Clinic's assistant and ask how you can help.",
                            }
                        ],
                        run_llm=True,
                    )
                ]
            )

        @transport.event_handler("on_client_disconnected")
        async def on_client_disconnected(transport_obj, client) -> None:
            logger.info(f"Voice client disconnected: {transport_obj.get_client_id(client)}")
            await worker.cancel()

        runner = WorkerRunner(handle_sigint=False)
        await runner.add_workers(worker)
        await runner.run()
