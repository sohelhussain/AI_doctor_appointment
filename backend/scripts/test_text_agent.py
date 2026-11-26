"""Scripted end-to-end text-mode test for the Meridian Health Clinic Gemini agent & tools."""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from pipecat.frames.frames import Frame, LLMFullResponseEndFrame, LLMMessagesAppendFrame, LLMTextFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import LLMContextAggregatorPair
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.services.google.llm import GoogleLLMService
from pipecat.workers.runner import WorkerRunner

from app.store import store
from app.voice_pipeline import SYSTEM_PROMPT, build_tools_and_register


class ResponseCollector(FrameProcessor):
    """Collects streamed LLM text frames and emits complete responses to an asyncio queue."""

    def __init__(self, response_queue: asyncio.Queue[str]) -> None:
        super().__init__()
        self._queue = response_queue
        self._buffer: list[str] = []

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        await super().process_frame(frame, direction)

        if isinstance(frame, LLMTextFrame):
            self._buffer.append(frame.text)
        elif isinstance(frame, LLMFullResponseEndFrame):
            text = "".join(self._buffer).strip()
            self._buffer.clear()
            if text:
                await self._queue.put(text)

        await self.push_frame(frame, direction)


async def send_turn(
    worker: PipelineWorker,
    response_queue: asyncio.Queue[str],
    user_text: str,
    timeout: float = 30.0,
) -> str:
    """Send a user message into the pipeline and wait for the assistant's reply."""
    print(f"\n[USER] {user_text}")
    await worker.queue_frames(
        [
            LLMMessagesAppendFrame(
                messages=[{"role": "user", "content": user_text}],
                run_llm=True,
            )
        ]
    )
    reply = await asyncio.wait_for(response_queue.get(), timeout=timeout)
    print(f"[ASSISTANT] {reply}")
    return reply


async def main() -> None:
    load_dotenv(BACKEND_DIR / ".env")
    gemini_api_key = os.getenv("GEMINI_API_KEY")
    if not gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY must be set in backend/.env")

    llm = GoogleLLMService(
        api_key=gemini_api_key,
        settings=GoogleLLMService.Settings(model="gemini-3.5-flash-lite"),
    )
    tools = build_tools_and_register(llm)
    context = LLMContext(
        messages=[{"role": "system", "content": SYSTEM_PROMPT}],
        tools=tools,
    )
    context_aggregator = LLMContextAggregatorPair(context)
    response_queue: asyncio.Queue[str] = asyncio.Queue()

    pipeline = Pipeline(
        [
            context_aggregator.user(),
            llm,
            ResponseCollector(response_queue),
            context_aggregator.assistant(),
        ]
    )
    worker = PipelineWorker(pipeline, params=PipelineParams(enable_metrics=False))
    runner = WorkerRunner(handle_sigint=False)
    await runner.add_workers(worker)

    runner_task = asyncio.create_task(runner.run())

    try:
        # Clean up any leftover test bookings from previous runs
        for appt in store.get_appointments():
            if appt["phone_number"] == "555-0199" and appt["status"] == "booked":
                store.cancel_appointment("555-0199")

        # Wait briefly for pipeline StartFrame propagation
        await asyncio.sleep(0.5)

        # Turn 1: Check availability
        reply1 = await send_turn(
            worker,
            response_queue,
            "Hi, can you check availability for Cardiology?",
        )
        assert reply1, "Expected non-empty availability response"

        # Turn 2: Choose first slot, give name and phone number
        reply2 = await send_turn(
            worker,
            response_queue,
            "I'd like the first available slot. My name is Alice Morgan and my phone number is 555-0199.",
        )
        assert any(d in reply2 for d in ("5", "0", "9")), (
            f"Expected assistant to read back phone number digits, got: {reply2}"
        )

        # Ensure it did NOT book before confirmation
        pre_confirm = [
            a for a in store.get_appointments()
            if a["patient_name"] == "Alice Morgan" and a["status"] == "booked"
        ]
        assert not pre_confirm, "Appointment should not be booked before phone confirmation!"

        # Turn 3: Confirm phone number -> should trigger book_appointment
        reply3 = await send_turn(
            worker,
            response_queue,
            "Yes, that's right.",
        )
        assert reply3, "Expected booking confirmation message"

        booked = [
            a for a in store.get_appointments()
            if a["patient_name"] == "Alice Morgan" and a["status"] == "booked"
        ]
        assert booked, "Expected confirmed appointment for Alice Morgan in store after booking!"
        booked_id = booked[0]["id"]
        print(f"\n[VERIFY] Booked appointment verified in store: id={booked_id}")

        # Turn 4: Request cancellation with phone number -> should read back digits first
        reply4 = await send_turn(
            worker,
            response_queue,
            "Actually, I need to cancel my appointment. My phone number is 555-0199.",
        )
        assert any(d in reply4 for d in ("5", "0", "9")), (
            f"Expected assistant to read back phone number before cancelling, got: {reply4}"
        )

        # Turn 5: Confirm cancellation -> should trigger cancel_appointment
        reply5 = await send_turn(
            worker,
            response_queue,
            "Yes, please cancel it.",
        )
        assert reply5, "Expected cancellation confirmation message"

        cancelled = [
            a for a in store.get_appointments()
            if a["id"] == booked_id and a["status"] == "cancelled"
        ]
        assert cancelled, f"Expected appointment {booked_id} to be marked cancelled in store!"
        print(f"[VERIFY] Cancelled appointment verified in store: id={booked_id}")
        print("\nALL TEXT AGENT CHECKS PASSED!")
    finally:
        await worker.cancel()
        await runner_task


if __name__ == "__main__":
    asyncio.run(main())
