/**
 * Time handling. Everything the user sees is in Toronto time.
 *
 * Open-Meteo is called with `timezone=America/Toronto`, so it returns local wall-clock
 * strings like "2026-12-03T14:00" (no offset). We deliberately keep these as strings
 * and never pass them to `new Date()`: that would interpret them in the *server's*
 * timezone (UTC on Vercel) and shift every slot by 4–5 hours.
 */
export const TIMEZONE = 'America/Toronto';

export interface LocalNow {
  /** YYYY-MM-DD in Toronto */
  date: string;
  /** Fractional hour in Toronto, e.g. 14.5 = 2:30 PM */
  hour: number;
}

export function torontoNow(now: Date = new Date()): LocalNow {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour) + Number(parts.minute) / 60,
  };
}

/** "2026-12-03" + n days, as a calendar date (no timezone involved). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "2026-12-03" -> "Thu, Dec 3" */
export function formatDate(date: string, style: 'short' | 'long' = 'short'): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'UTC',
    weekday: style === 'long' ? 'long' : 'short',
    month: style === 'long' ? 'long' : 'short',
    day: 'numeric',
  }).format(new Date(`${date}T12:00:00Z`));
}

/** Relative day name for the next few days: "Today", "Tomorrow", else "Thu, Dec 3". */
export function friendlyDate(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return formatDate(date);
}

/** 14 -> "2 PM", 12 -> "12 PM", 10 -> "10 AM" */
export function formatHour(hour: number): string {
  const h = Math.floor(hour);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const minutes = Math.round((hour - h) * 60);
  return minutes ? `${h12}:${String(minutes).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
}

/** "2026-12-03T16:41" -> 16.683 (fractional local hour) */
export function localHourOf(isoLocal: string): number {
  const [, time = '00:00'] = isoLocal.split('T');
  const [h, m] = time.split(':').map(Number);
  return h + m / 60;
}
