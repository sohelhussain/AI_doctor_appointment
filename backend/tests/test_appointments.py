"""Unit tests for AppointmentStore, tool functions, and EventBus."""

from __future__ import annotations

import asyncio
import datetime
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import tools  # noqa: E402
from app.events import EventBus  # noqa: E402
from app.store import AppointmentStore  # noqa: E402


@pytest.fixture()
def temp_store(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> AppointmentStore:
    """Create an isolated SQLite AppointmentStore and wire tools.store to it."""
    test_store = AppointmentStore(db_path=tmp_path / "test_appointments.db")
    monkeypatch.setattr(tools, "store", test_store)
    return test_store


def test_seeded_doctors_and_slots(temp_store: AppointmentStore) -> None:
    doctors = temp_store.get_doctors()
    assert len(doctors) == 5

    specialities = {doc["speciality"] for doc in doctors}
    assert len(specialities) == 4
    assert {"Cardiology", "Dermatology", "Pediatrics", "General Medicine"} == specialities

    today = datetime.date.today()
    expected_dates = {(today + datetime.timedelta(days=i)).isoformat() for i in range(7)}
    for doc in doctors:
        doc_dates = {slot["date"] for slot in doc["slots"]}
        assert doc_dates == expected_dates
        assert all(slot["is_booked"] is False for slot in doc["slots"])


def test_check_doctor_availability_filters(temp_store: AppointmentStore) -> None:
    all_result = tools.check_doctor_availability()
    assert all_result["count"] == 5 * 7 * 4
    assert len(all_result["available_slots"]) == all_result["count"]

    by_doctor = tools.check_doctor_availability(doctor_name="maya")
    assert by_doctor["count"] == 7 * 4
    assert all(slot["doctor_name"] == "Dr. Maya Patel" for slot in by_doctor["available_slots"])

    by_speciality = tools.check_doctor_availability(speciality="general medicine")
    assert by_speciality["count"] == 2 * 7 * 4
    assert all(slot["speciality"] == "General Medicine" for slot in by_speciality["available_slots"])

    target_date = datetime.date.today().isoformat()
    by_date = tools.check_doctor_availability(date=target_date)
    assert by_date["count"] == 5 * 4
    assert all(slot["date"] == target_date for slot in by_date["available_slots"])

    combined = tools.check_doctor_availability(
        doctor_name="reyes",
        speciality="dermatology",
        date=target_date,
    )
    assert combined["count"] == 4
    assert all(
        slot["doctor_name"] == "Dr. Julian Reyes" and slot["date"] == target_date
        for slot in combined["available_slots"]
    )


def test_book_appointment_succeeds_and_marks_slot_booked(temp_store: AppointmentStore) -> None:
    slots = tools.check_doctor_availability(doctor_name="Maya Patel")["available_slots"]
    chosen = slots[0]

    result = tools.book_appointment(
        doctor_id=chosen["doctor_id"],
        slot_id=chosen["slot_id"],
        patient_name="Alice Johnson",
        phone_number="(555) 123-4567",
    )

    assert result["success"] is True
    appt = result["appointment"]
    assert appt["doctor_id"] == chosen["doctor_id"]
    assert appt["slot_id"] == chosen["slot_id"]
    assert appt["patient_name"] == "Alice Johnson"
    assert appt["status"] == "booked"

    # Slot should no longer appear in available slots
    remaining = tools.check_doctor_availability(doctor_name="Maya Patel")["available_slots"]
    assert all(s["slot_id"] != chosen["slot_id"] for s in remaining)

    # Doctor's slot record should reflect is_booked=True
    maya = next(d for d in temp_store.get_doctors() if d["id"] == chosen["doctor_id"])
    booked_slot = next(s for s in maya["slots"] if s["id"] == chosen["slot_id"])
    assert booked_slot["is_booked"] is True

    # Appointments list should include the new booking
    appointments = temp_store.get_appointments()
    assert len(appointments) == 1
    assert appointments[0]["id"] == appt["id"]


def test_double_booking_same_slot_blocked(temp_store: AppointmentStore) -> None:
    chosen = tools.check_doctor_availability()["available_slots"][0]

    first = tools.book_appointment(
        doctor_id=chosen["doctor_id"],
        slot_id=chosen["slot_id"],
        patient_name="Alice Johnson",
        phone_number="555-111-2222",
    )
    assert first["success"] is True

    second = tools.book_appointment(
        doctor_id=chosen["doctor_id"],
        slot_id=chosen["slot_id"],
        patient_name="Bob Smith",
        phone_number="555-333-4444",
    )
    assert second == {"success": False, "error": "Slot is already booked"}

    with pytest.raises(ValueError, match="already booked"):
        temp_store.book_appointment(
            doctor_id=chosen["doctor_id"],
            slot_id=chosen["slot_id"],
            patient_name="Bob Smith",
            phone_number="555-333-4444",
        )


def test_cancel_appointment_by_phone_frees_slot(temp_store: AppointmentStore) -> None:
    chosen = tools.check_doctor_availability()["available_slots"][0]

    booked = tools.book_appointment(
        doctor_id=chosen["doctor_id"],
        slot_id=chosen["slot_id"],
        patient_name="Alice Johnson",
        phone_number="(555) 123-4567",
    )
    assert booked["success"] is True

    # Cancel using differently formatted phone number with +1 prefix
    cancelled = tools.cancel_appointment("+1 555-123-4567")
    assert cancelled["success"] is True
    assert cancelled["appointment"]["status"] == "cancelled"
    assert cancelled["appointment"]["id"] == booked["appointment"]["id"]

    # Slot should be open again
    available_ids = {s["slot_id"] for s in tools.check_doctor_availability()["available_slots"]}
    assert chosen["slot_id"] in available_ids

    # Slot can be booked again
    rebooked = tools.book_appointment(
        doctor_id=chosen["doctor_id"],
        slot_id=chosen["slot_id"],
        patient_name="Charlie Brown",
        phone_number="555-987-6543",
    )
    assert rebooked["success"] is True


def test_cancel_appointment_unknown_phone_handled_cleanly(temp_store: AppointmentStore) -> None:
    result = tools.cancel_appointment("999-000-1111")
    assert result == {
        "success": False,
        "error": "No active appointment found for that phone number",
    }

    with pytest.raises(ValueError, match="No active appointment"):
        temp_store.cancel_appointment("999-000-1111")


def test_event_bus_publishes_booking_and_cancellation_events(
    temp_store: AppointmentStore,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    bus = EventBus()
    monkeypatch.setattr(tools, "event_bus", bus)

    async def scenario() -> list[dict]:
        received: list[dict] = []

        async def consumer() -> None:
            async for event in bus.subscribe():
                received.append(event)
                if len(received) == 2:
                    break

        task = asyncio.create_task(consumer())
        await asyncio.sleep(0)

        chosen = tools.check_doctor_availability()["available_slots"][0]
        tools.book_appointment(
            doctor_id=chosen["doctor_id"],
            slot_id=chosen["slot_id"],
            patient_name="Dana White",
            phone_number="555-444-3333",
        )
        await asyncio.sleep(0)

        tools.cancel_appointment("555-444-3333")
        await asyncio.wait_for(task, timeout=2.0)
        return received

    events = asyncio.run(scenario())
    assert [e["event"] for e in events] == ["appointment_booked", "appointment_cancelled"]
    assert events[0]["data"]["appointment"]["status"] == "booked"
    assert events[1]["data"]["appointment"]["status"] == "cancelled"
    assert "timestamp" in events[0]["data"]
    assert "timestamp" in events[1]["data"]
