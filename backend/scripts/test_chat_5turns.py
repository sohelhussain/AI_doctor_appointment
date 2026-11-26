"""End-to-end test for POST /api/chat: 5+ consecutive turns including book & cancel."""

import json
import sys
import uuid
import httpx

BASE_URL = "http://localhost:8000"


def main() -> None:
    session_id = f"chat-test-{uuid.uuid4().hex[:8]}"
    phone = "555-0188"

    turns = [
        "Hi",
        "I want to book an appointment at 2 p.m. with Dr. Maya Patel on Thursday the 26th.",
        f"My name is Jordan Lee and my phone number is {phone}.",
        "Yes, that's right.",
        f"Actually, please cancel my appointment for {phone}.",
        "Yes, cancel it.",
    ]

    with httpx.Client(timeout=45.0) as client:
        for i, msg in enumerate(turns, start=1):
            print(f"\n[TURN {i} USER] {msg}")
            r = client.post(
                f"{BASE_URL}/api/chat",
                json={"message": msg, "session_id": session_id},
            )
            assert r.status_code == 200, f"Turn {i} failed ({r.status_code}): {r.text}"
            reply = r.json().get("reply", "").strip()
            print(f"[TURN {i} AGENT] {reply}")
            assert reply, f"Turn {i} returned empty reply!"

            # After turn 3 (phone given, before 'Yes'), must NOT be booked yet
            if i == 3:
                appts = client.get(f"{BASE_URL}/appointments").json()["appointments"]
                active = [
                    a for a in appts
                    if a["phone_number"] == phone and a["status"] == "booked"
                ]
                assert not active, f"Booked BEFORE caller confirmed phone number! {active}"

            # After turn 4 ('Yes, that's right'), must be booked
            if i == 4:
                appts = client.get(f"{BASE_URL}/appointments").json()["appointments"]
                active = [
                    a for a in appts
                    if a["phone_number"] == phone and a["status"] == "booked"
                ]
                assert active, f"Expected active booking for {phone} after turn 4, got: {appts}"
                print(f"[VERIFY] Booked appointment: {active[0]['id']}")

        # After turn 6, must be cancelled
        appts = client.get(f"{BASE_URL}/appointments").json()["appointments"]
        active = [
            a for a in appts
            if a["phone_number"] == phone and a["status"] == "booked"
        ]
        assert not active, f"Expected appointment for {phone} to be cancelled, still active: {active}"
        print(f"\n[VERIFY] Cancellation verified for {phone}!")
        print("ALL 6 TYPED CHAT TURNS PASSED!")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as e:
        print(f"FAILED: {e}", file=sys.stderr)
        sys.exit(1)
