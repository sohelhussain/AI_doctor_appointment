/**
 * Synthesizes subtle, clinical-grade ring and end-call tones using Web Audio API.
 * Requires no external audio assets.
 */

function createAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  try {
    return new Ctx();
  } catch {
    return null;
  }
}

/**
 * Starts a soft US-style dual-tone ring cadence (440Hz + 480Hz).
 * Returns a cleanup function that stops the ring immediately.
 */
export function startRingTone(): () => void {
  const ctx = createAudioContext();
  if (!ctx) return () => {};

  let stopped = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const playBurst = () => {
    if (stopped || ctx.state === "closed") return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.035, now + 0.04);
    gain.gain.setValueAtTime(0.035, now + 0.9);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);
    gain.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = "sine";
    osc2.type = "sine";
    osc1.frequency.setValueAtTime(440, now);
    osc2.frequency.setValueAtTime(480, now);

    osc1.connect(gain);
    osc2.connect(gain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 1.05);
    osc2.stop(now + 1.05);
  };

  playBurst();
  timer = setInterval(playBurst, 2600);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
    if (ctx.state !== "closed") {
      void ctx.close().catch(() => {});
    }
  };
}

/**
 * Plays a brief, gentle two-note descending end-call chime.
 */
export function playEndCallTone(): void {
  const ctx = createAudioContext();
  if (!ctx) return;

  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const notes = [
    { freq: 480, start: 0, duration: 0.12 },
    { freq: 360, start: 0.13, duration: 0.18 },
  ];

  for (const note of notes) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now + note.start);
    gain.gain.exponentialRampToValueAtTime(0.045, now + note.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      now + note.start + note.duration
    );
    gain.connect(ctx.destination);

    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(note.freq, now + note.start);
    osc.connect(gain);
    osc.start(now + note.start);
    osc.stop(now + note.start + note.duration + 0.02);
  }

  setTimeout(() => {
    if (ctx.state !== "closed") {
      void ctx.close().catch(() => {});
    }
  }, 500);
}
