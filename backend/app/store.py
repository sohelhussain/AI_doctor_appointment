"""SQLite-backed appointment and doctor schedule store."""

from __future__ import annotations

import datetime
import re
import sqlite3
import threading
import uuid
from pathlib import Path
from typing import Any

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "appointments.db"

DEFAULT_SLOT_TIMES = ("09:00", "10:30", "14:00", "15:30")

SEED_DOCTORS: tuple[dict[str, str], ...] = (
    {
        "id": "doc-1",
        "name": "Dr. Maya Patel",
        "speciality": "Cardiology",
        "bio": "Board-certified cardiologist specializing in preventive heart care and hypertension management.",
    },
    {
        "id": "doc-2",
        "name": "Dr. Julian Reyes",
        "speciality": "Dermatology",
        "bio": "Clinical dermatologist focused on skin screenings, eczema, and acute dermatological care.",
    },
    {
        "id": "doc-3",
        "name": "Dr. Hannah Brooks",
        "speciality": "Pediatrics",
        "bio": "Pediatrician with 12 years of experience in child wellness, immunizations, and acute visits.",
    },
    {
        "id": "doc-4",
        "name": "Dr. Marcus Chen",
        "speciality": "General Medicine",
        "bio": "Primary care physician offering comprehensive adult checkups, diagnostics, and chronic care.",
    },
    {
        "id": "doc-5",
        "name": "Dr. Elena Rostova",
        "speciality": "General Medicine",
        "bio": "Family medicine specialist dedicated to same-day consultations and holistic preventive care.",
    },
)


def normalize_phone(phone_number: str) -> str:
    """Normalize a phone number to comparable digits (stripping formatting and leading US +1)."""
    digits = re.sub(r"\D", "", phone_number or "")
    if len(digits) == 11 and digits.startswith("1"):
        digits = digits[1:]
    return digits


def _utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


class AppointmentStore:
    """Thread-safe SQLite store for doctors, time slots, and appointments."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path) if db_path is not None else DEFAULT_DB_PATH
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False, isolation_level=None)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def _init_db(self) -> None:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute("BEGIN")
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS doctors (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        speciality TEXT NOT NULL,
                        bio TEXT NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS slots (
                        id TEXT PRIMARY KEY,
                        doctor_id TEXT NOT NULL REFERENCES doctors(id),
                        date TEXT NOT NULL,
                        time TEXT NOT NULL,
                        is_booked INTEGER NOT NULL DEFAULT 0
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS appointments (
                        id TEXT PRIMARY KEY,
                        doctor_id TEXT NOT NULL REFERENCES doctors(id),
                        slot_id TEXT NOT NULL REFERENCES slots(id),
                        patient_name TEXT NOT NULL,
                        phone_number TEXT NOT NULL,
                        phone_normalized TEXT NOT NULL,
                        status TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    )
                    """
                )
                count = conn.execute("SELECT COUNT(*) FROM doctors").fetchone()[0]
                if count == 0:
                    self._seed_data(conn)
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
            finally:
                conn.close()

    def _seed_data(self, conn: sqlite3.Connection) -> None:
        today = datetime.date.today()
        for doc in SEED_DOCTORS:
            conn.execute(
                "INSERT INTO doctors (id, name, speciality, bio) VALUES (?, ?, ?, ?)",
                (doc["id"], doc["name"], doc["speciality"], doc["bio"]),
            )
            for day_offset in range(7):
                slot_date = (today + datetime.timedelta(days=day_offset)).isoformat()
                for slot_time in DEFAULT_SLOT_TIMES:
                    slot_id = f"{doc['id']}-{slot_date}-{slot_time.replace(':', '')}"
                    conn.execute(
                        "INSERT INTO slots (id, doctor_id, date, time, is_booked) VALUES (?, ?, ?, ?, 0)",
                        (slot_id, doc["id"], slot_date, slot_time),
                    )

    def get_doctors(self) -> list[dict[str, Any]]:
        """Return all doctors with their schedule slots."""
        with self._lock:
            conn = self._connect()
            try:
                doctors_rows = conn.execute(
                    "SELECT id, name, speciality, bio FROM doctors ORDER BY id"
                ).fetchall()
                slot_rows = conn.execute(
                    "SELECT id, doctor_id, date, time, is_booked FROM slots ORDER BY date, time"
                ).fetchall()
            finally:
                conn.close()

        slots_by_doc: dict[str, list[dict[str, Any]]] = {}
        for row in slot_rows:
            slots_by_doc.setdefault(row["doctor_id"], []).append(
                {
                    "id": row["id"],
                    "date": row["date"],
                    "time": row["time"],
                    "is_booked": bool(row["is_booked"]),
                }
            )

        return [
            {
                "id": doc["id"],
                "name": doc["name"],
                "speciality": doc["speciality"],
                "bio": doc["bio"],
                "slots": slots_by_doc.get(doc["id"], []),
            }
            for doc in doctors_rows
        ]

    def get_appointments(self) -> list[dict[str, Any]]:
        """Return all appointments ordered from newest to oldest."""
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    """
                    SELECT
                        a.id,
                        a.doctor_id,
                        d.name AS doctor_name,
                        d.speciality,
                        a.slot_id,
                        s.date,
                        s.time,
                        a.patient_name,
                        a.phone_number,
                        a.status,
                        a.created_at,
                        a.updated_at
                    FROM appointments a
                    JOIN doctors d ON d.id = a.doctor_id
                    JOIN slots s ON s.id = a.slot_id
                    ORDER BY a.created_at DESC, a.rowid DESC
                    """
                ).fetchall()
            finally:
                conn.close()

        return [dict(row) for row in rows]

    def check_doctor_availability(
        self,
        doctor_name: str | None = None,
        speciality: str | None = None,
        date: str | None = None,
    ) -> list[dict[str, Any]]:
        """Return open slots matching optional doctor_name, speciality, and date filters."""
        query = """
            SELECT
                d.id AS doctor_id,
                d.name AS doctor_name,
                d.speciality,
                s.id AS slot_id,
                s.date,
                s.time
            FROM slots s
            JOIN doctors d ON d.id = s.doctor_id
            WHERE s.is_booked = 0
        """
        params: list[str] = []
        if doctor_name and doctor_name.strip():
            query += " AND LOWER(d.name) LIKE ?"
            params.append(f"%{doctor_name.strip().lower()}%")
        if speciality and speciality.strip():
            query += " AND LOWER(d.speciality) LIKE ?"
            params.append(f"%{speciality.strip().lower()}%")
        if date and date.strip():
            query += " AND s.date = ?"
            params.append(date.strip())

        query += " ORDER BY s.date, s.time, d.name"

        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(query, params).fetchall()
            finally:
                conn.close()

        return [dict(row) for row in rows]

    def book_appointment(
        self,
        doctor_id: str,
        slot_id: str,
        patient_name: str,
        phone_number: str,
    ) -> dict[str, Any]:
        """Atomically book an open slot and return the created appointment."""
        clean_name = (patient_name or "").strip()
        if not clean_name:
            raise ValueError("Patient name is required")

        norm_phone = normalize_phone(phone_number)
        if not norm_phone:
            raise ValueError("Valid phone number is required")

        with self._lock:
            conn = self._connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                slot_row = conn.execute(
                    """
                    SELECT
                        s.id AS slot_id,
                        s.doctor_id,
                        s.date,
                        s.time,
                        s.is_booked,
                        d.name AS doctor_name,
                        d.speciality
                    FROM slots s
                    JOIN doctors d ON d.id = s.doctor_id
                    WHERE s.id = ? AND s.doctor_id = ?
                    """,
                    (slot_id, doctor_id),
                ).fetchone()

                if slot_row is None:
                    raise ValueError("Doctor or slot not found")
                if slot_row["is_booked"]:
                    raise ValueError("Slot is already booked")

                now_iso = _utc_now_iso()
                appt_id = f"appt-{uuid.uuid4().hex[:8]}"

                conn.execute("UPDATE slots SET is_booked = 1 WHERE id = ?", (slot_id,))
                conn.execute(
                    """
                    INSERT INTO appointments (
                        id, doctor_id, slot_id, patient_name, phone_number,
                        phone_normalized, status, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, 'booked', ?, ?)
                    """,
                    (
                        appt_id,
                        doctor_id,
                        slot_id,
                        clean_name,
                        phone_number.strip(),
                        norm_phone,
                        now_iso,
                        now_iso,
                    ),
                )
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
            finally:
                conn.close()

        return {
            "id": appt_id,
            "doctor_id": doctor_id,
            "doctor_name": slot_row["doctor_name"],
            "speciality": slot_row["speciality"],
            "slot_id": slot_id,
            "date": slot_row["date"],
            "time": slot_row["time"],
            "patient_name": clean_name,
            "phone_number": phone_number.strip(),
            "status": "booked",
            "created_at": now_iso,
            "updated_at": now_iso,
        }

    def cancel_appointment(self, phone_number: str) -> dict[str, Any]:
        """Cancel the most recent active appointment matching the normalized phone number."""
        norm_phone = normalize_phone(phone_number)
        if not norm_phone:
            raise ValueError("No active appointment found for that phone number")

        with self._lock:
            conn = self._connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                appt_row = conn.execute(
                    """
                    SELECT
                        a.id,
                        a.doctor_id,
                        d.name AS doctor_name,
                        d.speciality,
                        a.slot_id,
                        s.date,
                        s.time,
                        a.patient_name,
                        a.phone_number,
                        a.created_at
                    FROM appointments a
                    JOIN doctors d ON d.id = a.doctor_id
                    JOIN slots s ON s.id = a.slot_id
                    WHERE a.phone_normalized = ? AND a.status = 'booked'
                    ORDER BY a.created_at DESC, a.rowid DESC
                    LIMIT 1
                    """,
                    (norm_phone,),
                ).fetchone()

                if appt_row is None:
                    raise ValueError("No active appointment found for that phone number")

                now_iso = _utc_now_iso()
                conn.execute(
                    "UPDATE appointments SET status = 'cancelled', updated_at = ? WHERE id = ?",
                    (now_iso, appt_row["id"]),
                )
                conn.execute(
                    "UPDATE slots SET is_booked = 0 WHERE id = ?",
                    (appt_row["slot_id"],),
                )
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
            finally:
                conn.close()

        return {
            "id": appt_row["id"],
            "doctor_id": appt_row["doctor_id"],
            "doctor_name": appt_row["doctor_name"],
            "speciality": appt_row["speciality"],
            "slot_id": appt_row["slot_id"],
            "date": appt_row["date"],
            "time": appt_row["time"],
            "patient_name": appt_row["patient_name"],
            "phone_number": appt_row["phone_number"],
            "status": "cancelled",
            "created_at": appt_row["created_at"],
            "updated_at": now_iso,
        }


store = AppointmentStore()
