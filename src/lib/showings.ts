import { z } from 'zod';
import { CITIES } from './cities';
import { RATING_LABEL, SLOT_STARTS, type Rating, type SlotPlan } from './recommend';
import { addDays, type LocalNow } from './time';

/** How far ahead a showing can be booked. The forecast only covers ~7 days; later bookings get checked once it does. */
export const MAX_DAYS_AHEAD = 30;

const cleanText = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v);

export function showingInputSchema(now: LocalNow) {
  return z
    .object({
      address: z.preprocess(
        cleanText,
        z
          .string({ error: 'Please enter the property address' })
          .min(5, 'Please enter the full property address')
          .max(200, 'Address is too long'),
      ),
      agentName: z.preprocess(
        cleanText,
        z.string({ error: 'Please enter your name' }).min(2, 'Please enter your name').max(80, 'Name is too long'),
      ),
      city: z.enum(CITIES.map((c) => c.slug) as [string, ...string[]], { error: 'Please choose a city' }),
      date: z
        .string({ error: 'Please choose a date' })
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Please choose a date')
        .refine((d) => !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().startsWith(d), 'Please choose a valid date'),
      slotStart: z.coerce
        .number({ error: 'Please choose a time slot' })
        .refine((n) => SLOT_STARTS.includes(n), 'Please choose a time slot'),
    })
    .superRefine((v, ctx) => {
      if (v.date < now.date || (v.date === now.date && now.hour >= v.slotStart)) {
        ctx.addIssue({ code: 'custom', path: ['slotStart'], message: 'That time has already passed' });
      }
      if (v.date > addDays(now.date, MAX_DAYS_AHEAD)) {
        ctx.addIssue({ code: 'custom', path: ['date'], message: `Showings can be booked up to ${MAX_DAYS_AHEAD} days ahead` });
      }
    });
}

export type ShowingInput = z.infer<ReturnType<typeof showingInputSchema>>;

export interface ShowingRow {
  id: string;
  address: string;
  agent_name: string;
  city_slug: string;
  showing_date: string;
  slot_start: number;
  booked_score: number | null;
  booked_rating: Rating | null;
  booked_reason: string | null;
  created_at: string;
}

export type ShowingAlert =
  | 'turned_bad' // was fine when booked, now Poor
  | 'worse' // dropped noticeably since booking
  | 'poor' // Poor now (and already was, or no snapshot)
  | 'ok'
  | 'no_forecast'; // too far ahead, or weather temporarily unavailable

export interface ShowingCheck {
  alert: ShowingAlert;
  /** Short headline for the badge */
  headline: string;
  current: SlotPlan | null;
}

/** A drop this large between booking and now is worth an agent's attention. */
export const WORSENED_BY_POINTS = 20;

/**
 * Compare the forecast captured when the showing was booked with the current forecast.
 * The booking-time snapshot is stored with the showing, so "turned bad since it was
 * booked" is a real comparison, not a guess.
 */
export function checkShowing(
  booked: { score: number | null; rating: Rating | null },
  current: SlotPlan | null,
): ShowingCheck {
  if (!current) {
    return { alert: 'no_forecast', headline: 'Forecast not available yet', current: null };
  }

  const hadSnapshot = booked.score !== null && booked.rating !== null;

  if (current.rating === 'poor') {
    if (hadSnapshot && booked.rating !== 'poor') {
      return {
        alert: 'turned_bad',
        headline: `Forecast turned bad: was ${RATING_LABEL[booked.rating!]}, now Poor`,
        current,
      };
    }
    return { alert: 'poor', headline: 'Poor weather expected', current };
  }

  if (hadSnapshot && booked.score! - current.score >= WORSENED_BY_POINTS) {
    return {
      alert: 'worse',
      headline: `Forecast worse than when booked: was ${RATING_LABEL[booked.rating!]}, now ${RATING_LABEL[current.rating]}`,
      current,
    };
  }

  return { alert: 'ok', headline: `${RATING_LABEL[current.rating]} weather expected`, current };
}
