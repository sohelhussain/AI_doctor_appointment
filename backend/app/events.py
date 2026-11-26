"""In-memory async event bus for real-time appointment updates."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncGenerator
from typing import Any


class EventBus:
    """Broadcasts typed events to all active async subscribers."""

    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()

    def _dispatch_nowait(self, payload: dict[str, Any]) -> None:
        """Enqueue a payload to all current subscribers without awaiting."""
        for queue in list(self._subscribers):
            queue.put_nowait(payload)

    async def publish(self, event_type: str, data: dict[str, Any]) -> None:
        """Publish an event to all active subscribers."""
        payload = {"event": event_type, "data": data}
        for queue in list(self._subscribers):
            await queue.put(payload)

    def publish_nowait(self, event_type: str, data: dict[str, Any]) -> None:
        """Publish an event from synchronous code if an event loop is running."""
        payload = {"event": event_type, "data": data}
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        loop.call_soon_threadsafe(self._dispatch_nowait, payload)

    async def subscribe(self) -> AsyncGenerator[dict[str, Any], None]:
        """Yield events as they are published, cleaning up on disconnect."""
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
        self._subscribers.add(queue)
        try:
            while True:
                yield await queue.get()
        finally:
            self._subscribers.discard(queue)


event_bus = EventBus()
