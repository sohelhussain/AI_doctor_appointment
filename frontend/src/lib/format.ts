/**
 * Parse a YYYY-MM-DD calendar date without local-timezone drift.
 */
export function parseCalendarDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

/**
 * Format YYYY-MM-DD into a compact editorial label (e.g. "Thu, Nov 26").
 */
export function formatDateLabel(dateStr: string): string {
  const date = parseCalendarDate(dateStr);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

/**
 * Format YYYY-MM-DD into a compact day chip label (e.g. "Thu 26").
 */
export function formatDayChip(isoDate: string): string {
  const date = parseCalendarDate(isoDate);
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(
    date,
  );
  return `${weekday} ${date.getDate()}`;
}

/**
 * Format HH:MM (24h) into a clean 12-hour clinical time (e.g. "09:30 AM").
 */
export function formatSlotTime(timeStr: string): string {
  const [hoursStr, minutesStr] = timeStr.split(":");
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return timeStr;
  const period = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${String(displayHour).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${period}`;
}

/**
 * Format call duration in seconds as MM:SS.
 */
export function formatCallTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Format an ISO timestamp into HH:MM for transcript entries.
 */
export function formatTranscriptTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}
