"""Tool functions for checking availability, booking, and cancelling appointments."""

from __future__ import annotations

import datetime
from typing import Any

from app.events import event_bus
from app.store import store


def _utc_timestamp() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def check_doctor_availability(
    doctor_name: str | None = None,
    speciality: str | None = None,
    date: str | None = None,
) -> dict[str, Any]:
    """Check available appointment slots filtered by doctor name, speciality, or date (YYYY-MM-DD)."""
    slots = store.check_doctor_availability(
        doctor_name=doctor_name,
        speciality=speciality,
        date=date,
    )
    return {
        "available_slots": slots,
        "count": len(slots),
    }


def book_appointment(
    doctor_id: str,
    slot_id: str,
    patient_name: str,
    phone_number: str,
    phone_confirmed: bool = True,
) -> dict[str, Any]:
    """Book an open appointment slot for a patient and emit a real-time booking event."""
    if not phone_confirmed:
        return {
            "success": False,
            "error": (
                "You must read the phone number back digit-by-digit and get explicit 'yes' "
                "confirmation from the caller before proceeding."
            ),
        }

    try:
        appt = store.book_appointment(
            doctor_id=doctor_id,
            slot_id=slot_id,
            patient_name=patient_name,
            phone_number=phone_number,
        )
    except ValueError as exc:
        return {"success": False, "error": str(exc)}

    event_bus.publish_nowait(
        "appointment_booked",
        {"appointment": appt, "timestamp": _utc_timestamp()},
    )
    return {"success": True, "appointment": appt}


def cancel_appointment(phone_number: str, phone_confirmed: bool = True) -> dict[str, Any]:
    """Cancel the most recent active appointment for a phone number and emit a cancellation event."""
    if not phone_confirmed:
        return {
            "success": False,
            "error": (
                "You must read the phone number back digit-by-digit and get explicit 'yes' "
                "confirmation from the caller before proceeding."
            ),
        }

    try:
        appt = store.cancel_appointment(phone_number=phone_number)
    except ValueError as exc:
        return {"success": False, "error": str(exc)}

    event_bus.publish_nowait(
        "appointment_cancelled",
        {"appointment": appt, "timestamp": _utc_timestamp()},
    )
    return {"success": True, "appointment": appt}
