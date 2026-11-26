# Meridian Health — Frontend Redesign Plan

## 1. Color Palette (6 Named Hex Tokens)

| Token | Hex | Role |
|---|---|---|
| Peach glow | `#F6E6DA` | Top atmospheric warmth of the page canvas |
| Lilac haze | `#A59DC4` | Mid-canvas atmospheric transition |
| Dusk | `#8A7F9B` | Lower-canvas anchor |
| Ink | `#26222E` | Primary typography and high-contrast labels |
| Signal blue | `#3A86F5` | Primary action color (`Start call`, `Try call`, `Send`, active chips) |
| Coral | `#D9534F` | Destructive call/booking actions only (`End call`, `Cancel`) |

**Glass Surface Rules**:
- Primary panels: `rgba(255, 255, 255, 0.72)` with `backdrop-filter: blur(20px)`, `1px solid rgba(255, 255, 255, 0.50)`, soft diffused shadow `0 12px 36px rgba(38, 34, 46, 0.08)`.
- Fallback when `backdrop-filter` is unsupported: `@supports not (backdrop-filter: blur(1px))` raises panel background to `rgba(255, 255, 255, 0.94)`.
- Contrast floor: Ink `#26222E` on `0.72` white over `#8A7F9B` yields > 7.5:1; muted secondary ink `#4D465A` yields > 5.0:1 (exceeding 4.5:1 everywhere).

## 2. Typography

- **Headings & Greeting**: `Newsreader` (serif via `next/font/google`), optical size, normal weight (`400`–`500`).
- **UI, Body, Times & Data**: `Instrument Sans` (sans-serif via `next/font/google`) with `font-variant-numeric: tabular-nums` for slot times, phone numbers, and call timers. Zero monospace fonts.
- **Scale & Measure**:
  - Top bar title: `20px` (`Newsreader`)
  - Call greeting: `28px`–`32px` (`Newsreader`)
  - Panel headings: `18px` (`Newsreader`)
  - Body / transcript: `14px`–`15px` (`Instrument Sans`, max-width `< 65ch`)
  - Chips / timestamps: `12px`–`13px` (`Instrument Sans`, `tabular-nums`, sentence case, zero ALL CAPS)

## 3. Layout Wireframes

### Desktop (`1440x900` — single viewport, no page scroll)

```
+----------------------------------------------------------------------+
| Meridian Health                            Connected       Try call  |
+-------------------+------------------------------+-------------------+
| Doctors           |                              | Appointments      |
| [All] [Patel] ... |     Waveform Orb (live)      |                   |
|                   |  "How can we help today?"    |  Jordan Lee       |
| [Thu 26] [Fri 27] |                              |  Dr. Maya Patel   |
|                   |  [Start call]       [Mute]   |  Thu 26, 2:00 PM  |
| Open times:       |                              |                   |
| [9:00 AM]         |  Reception: ...              |  (newest first,   |
| [10:30 AM]        |  You: ...                    |   row highlights  |
|                   |                              |   on change)      |
|                   |  [Message reception...] [Send]|                  |
+-------------------+------------------------------+-------------------+
```

### Mobile (`390x844` — bottom tabs, Call open by default)

```
+------------------------------------+
| Meridian Health   Connected  Try   |
+------------------------------------+
|                                    |
|        Waveform Orb (live)         |
|      "How can we help today?"      |
|      [Start call]      [Mute]      |
|                                    |
|   Reception: ...                   |
|   You: ...                         |
|                                    |
|  [Message reception...]    [Send]  |
+------------------------------------+
|   Call   |   Doctors   |  Appts    |
+------------------------------------+
```

## 4. Principles & Radius Hierarchy

- **Radius hierarchy** (never identical rounded cards everywhere):
  - Center Call panel: `28px` (`rounded-[28px]`)
  - Side panels (Doctors, Appointments): `20px` (`rounded-[20px]`)
  - Inner cards / booking rows / transcript bubbles: `14px` (`rounded-[14px]`)
  - Chips, day pills, action buttons: `9999px` (`rounded-full`)
- **Single bold focal point**: The live audio-reactive waveform orb inside the Call panel carries the visual energy; Doctors and Appointments remain calm, scannable glass lists.
- **Action-driven motion only**: One subtle orchestrated entrance on initial load; afterwards motion only responds to actions (new/updated appointment row slide-in + highlight, call state cross-fade, toast enter/exit). `prefers-reduced-motion: reduce` disables all animations.

## 5. Self-Review & Revisions Against the Brief

After reviewing the initial draft against the brief:
1. **Removed all generic "dashboard" tells**: Stripped eyebrow labels ("VOICE RECEPTION", "NEXT 7 DAYS"), stripped `uppercase` tracking labels, stripped `font-mono` from times/phones/timers, and stripped em dashes (`—`) from all UI copy and `<title>`.
2. **Doctors panel simplification**: Replaced the 5-card × 7-day stacked grid (which forced vertical page scrolling and struck-through booked slots) with compact doctor chips + a 7-day strip + open-only time pills for the selected day, fitting comfortably inside `1440x900` without page scroll.
3. **Raised glass opacity to 0.72**: Initial 0.60 white risked dropping secondary text below 4.5:1 over `#8A7F9B` dusk; raising panel opacity to `0.72` (and `0.85` for interactive inputs/modals) guarantees >= 4.5:1 contrast.
4. **Unified voice + typed transcript & composer**: Kept one transcript stream and one composer in the Call panel, with mic + Start/End/Mute controls right above it.
