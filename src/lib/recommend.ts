/**
 * Showing recommendation logic.
 *
 * Every 2-hour daytime slot starts at 100 points and loses points for things that hurt a
 * showing or open house. Each rule is tied to a real-world effect:
 *
 *  - Precipitation (biggest factor): fewer visitors, wet/muddy floors, and buyers rush past the yard.
 *    Snow costs extra (slush tracked inside, unsafe driveways). Thunderstorms and freezing rain
 *    are near-cancellations: people won't come and steps are dangerous.
 *  - Feels-like temperature: deep cold or heat keeps people away and makes walking the lot unpleasant.
 *    Mild cold costs little, since Canadians still go to showings at 2 °C.
 *  - Wind gusts: doors slamming, signs blowing over, an unpleasant wait at the door.
 *  - Darkness after sunset: buyers can't judge curb appeal, the yard or the street, and photos look worse.
 *    In December the sun sets around 4:40 PM, so the 4–6 PM slot is penalised.
 *  - Fog and heavy overcast: minor; the home simply shows less well.
 *
 * Score >= 80 is Great, >= 60 Good, >= 40 Fair, below 40 Poor.
 */
import { addDays, formatHour, friendlyDate, localHourOf, type LocalNow } from './time';
import type { DayWeather, Forecast, HourWeather } from './weather/types';

export const SLOTS = [
  { start: 10, end: 12 },
  { start: 12, end: 14 },
  { start: 14, end: 16 },
  { start: 16, end: 18 },
] as const;
export const SLOT_STARTS: readonly number[] = SLOTS.map((s) => s.start);

export type Rating = 'great' | 'good' | 'fair' | 'poor';

export const RATING_LABEL: Record<Rating, string> = { great: 'Great', good: 'Good', fair: 'Fair', poor: 'Poor' };

export function ratingFor(score: number): Rating {
  if (score >= 80) return 'great';
  if (score >= 60) return 'good';
  if (score >= 40) return 'fair';
  return 'poor';
}

export interface SlotPlan {
  date: string;
  start: number;
  end: number;
  /** "10 AM – 12 PM" */
  label: string;
  score: number;
  rating: Rating;
  /** Plain-English reason, e.g. "Dry and 12°C, light wind" */
  reason: string;
  temperature: number;
  feelsLike: number;
  precipProbability: number;
  windGusts: number;
  weatherCode: number;
  afterDark: boolean;
}

export interface DayPlan {
  date: string;
  /** "Today", "Tomorrow", "Sat, Dec 6" */
  label: string;
  weather: DayWeather;
  /**
   * Weather during showing hours (10 AM – 6 PM) only. Open-Meteo's daily values cover
   * the full 24 h, so overnight rain would make a dry afternoon look like a wet day.
   */
  daytime: DaytimeSummary;
  /** Upcoming slots in time order */
  slots: SlotPlan[];
  best: SlotPlan;
  score: number;
  rating: Rating;
  reason: string;
  /** 1 = best day of the week */
  rank: number;
}

export interface DaytimeSummary {
  tempHigh: number;
  tempLow: number;
  precipProbabilityMax: number;
  windGustsMax: number;
  weatherCode: number;
}

export function summarizeDaytime(forecast: Forecast, date: string): DaytimeSummary | null {
  const first = SLOTS[0].start;
  const last = SLOTS[SLOTS.length - 1].end;
  const hours = hoursInSlot(forecast, date, first, last);
  if (hours.length === 0) return null;
  return {
    tempHigh: Math.round(max(hours.map((h) => h.temperature))),
    tempLow: Math.round(Math.min(...hours.map((h) => h.temperature))),
    precipProbabilityMax: Math.round(max(hours.map((h) => h.precipProbability))),
    windGustsMax: Math.round(max(hours.map((h) => h.windGusts))),
    weatherCode: worstCode(hours.map((h) => h.weatherCode)),
  };
}

export interface WeekPlan {
  /** Date order */
  days: DayPlan[];
  /** Best three slots across the whole week */
  topSlots: SlotPlan[];
}

const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);
const FREEZING_CODES = new Set([56, 57, 66, 67]);
const THUNDER_CODES = new Set([95, 96, 99]);
const FOG_CODES = new Set([45, 48]);

interface Factor {
  penalty: number;
  phrase: string | null;
}

const max = (xs: number[]) => Math.max(...xs);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]) => sum(xs) / xs.length;

function precipitationFactor(hours: HourWeather[]): Factor {
  const codes = hours.map((h) => h.weatherCode);
  const prob = Math.round(max(hours.map((h) => h.precipProbability)));
  const total = sum(hours.map((h) => h.precipitation));
  const snowy = sum(hours.map((h) => h.snowfall)) > 0 || codes.some((c) => SNOW_CODES.has(c));
  const kind = snowy ? 'snow' : 'rain';
  const Kind = snowy ? 'Snow' : 'Rain';

  if (codes.some((c) => THUNDER_CODES.has(c))) return { penalty: 70, phrase: 'Thunderstorms likely' };
  if (codes.some((c) => FREEZING_CODES.has(c))) return { penalty: 70, phrase: 'Freezing rain, icy walkways' };

  let factor: Factor;
  if (total >= 2) factor = { penalty: 65, phrase: `${Kind} expected (${total.toFixed(1)} mm)` };
  else if (prob >= 70) factor = { penalty: 65, phrase: `${Kind} likely (${prob}%)` };
  else if (prob >= 40 || total >= 0.5) factor = { penalty: 42, phrase: `${prob}% chance of ${kind}` };
  else if (prob >= 20) factor = { penalty: 10, phrase: `Small chance of ${kind} (${prob}%)` };
  else return { penalty: 0, phrase: null };

  if (snowy) factor.penalty += 10;
  return factor;
}

function temperatureFactor(hours: HourWeather[]): Factor & { temp: number; feels: number } {
  const temp = Math.round(mean(hours.map((h) => h.temperature)));
  const feels = Math.round(mean(hours.map((h) => h.feelsLike)));
  const phrase = Math.abs(feels - temp) >= 3 ? `${temp}°C (feels ${feels}°C)` : `${temp}°C`;

  let penalty = 0;
  if (feels < -15) penalty = 35;
  else if (feels < -5) penalty = 20;
  else if (feels < 5) penalty = 10;
  else if (feels < 12) penalty = 3;
  else if (feels <= 26) penalty = 0;
  else if (feels <= 30) penalty = 5;
  else if (feels <= 35) penalty = 15;
  else penalty = 30;

  return { penalty, phrase, temp, feels };
}

function windFactor(hours: HourWeather[]): Factor & { gusts: number } {
  const gusts = Math.round(max(hours.map((h) => h.windGusts)));
  if (gusts >= 70) return { penalty: 30, phrase: `very windy (gusts ${gusts} km/h)`, gusts };
  if (gusts >= 50) return { penalty: 15, phrase: `windy (gusts ${gusts} km/h)`, gusts };
  if (gusts >= 35) return { penalty: 5, phrase: 'breezy', gusts };
  return { penalty: 0, phrase: 'light wind', gusts };
}

function darknessFactor(start: number, end: number, day: DayWeather): Factor & { afterDark: boolean } {
  const sunset = localHourOf(day.sunset);
  const darkHours = Math.max(0, end - Math.max(start, sunset));
  const ratio = darkHours / (end - start);
  if (ratio <= 0) return { penalty: 0, phrase: null, afterDark: false };
  return {
    penalty: Math.round(30 * ratio),
    phrase: ratio >= 1 ? 'after sunset' : `dark from ${formatHour(sunset)}`,
    afterDark: ratio >= 0.5,
  };
}

function lookFactor(hours: HourWeather[], dry: boolean): Factor & { sunny: boolean } {
  const codes = hours.map((h) => h.weatherCode);
  const cloud = mean(hours.map((h) => h.cloudCover));
  if (codes.some((c) => FOG_CODES.has(c))) return { penalty: 10, phrase: 'foggy', sunny: false };
  if (dry && cloud >= 85) return { penalty: 5, phrase: 'overcast', sunny: false };
  return { penalty: 0, phrase: null, sunny: dry && cloud <= 25 };
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Score one slot from its hourly weather. `hours` must be the hours inside the slot. */
export function scoreSlot(date: string, start: number, end: number, hours: HourWeather[], day: DayWeather): SlotPlan {
  if (hours.length === 0) throw new Error('scoreSlot needs at least one hour of data');

  const precip = precipitationFactor(hours);
  const temp = temperatureFactor(hours);
  const wind = windFactor(hours);
  const dark = darknessFactor(start, end, day);
  const look = lookFactor(hours, precip.penalty === 0);

  const penalty = precip.penalty + temp.penalty + wind.penalty + dark.penalty + look.penalty;
  const score = Math.max(0, Math.min(100, 100 - penalty));

  const lead = precip.phrase ?? (look.sunny && !dark.afterDark ? 'Sunny' : 'Dry');
  const extras = [dark.phrase, look.phrase].filter(Boolean);
  const reason = capitalize(`${lead} and ${temp.phrase}, ${wind.phrase}${extras.map((e) => `, ${e}`).join('')}`);

  return {
    date,
    start,
    end,
    label: `${formatHour(start)} – ${formatHour(end)}`,
    score,
    rating: ratingFor(score),
    reason,
    temperature: temp.temp,
    feelsLike: temp.feels,
    precipProbability: Math.round(max(hours.map((h) => h.precipProbability))),
    windGusts: wind.gusts,
    weatherCode: worstCode(hours.map((h) => h.weatherCode)),
    afterDark: dark.afterDark,
  };
}

/** WMO codes roughly increase with severity; show the worst weather in the slot. */
function worstCode(codes: number[]): number {
  return max(codes);
}

/** Hours whose start falls inside [start, end) on `date`. */
export function hoursInSlot(forecast: Forecast, date: string, start: number, end: number): HourWeather[] {
  return forecast.hours.filter((h) => {
    if (!h.time.startsWith(date)) return false;
    const hour = localHourOf(h.time);
    return hour >= start && hour < end;
  });
}

/** Score a specific slot (used for saved showings). Null if the forecast doesn't cover it. */
export function evaluateSlot(forecast: Forecast, date: string, start: number): SlotPlan | null {
  const slot = SLOTS.find((s) => s.start === start);
  const day = forecast.days.find((d) => d.date === date);
  if (!slot || !day) return null;
  const hours = hoursInSlot(forecast, date, slot.start, slot.end);
  if (hours.length < slot.end - slot.start) return null;
  return scoreSlot(date, slot.start, slot.end, hours, day);
}

/** Best first; on a tie, the sooner slot wins (more useful to an agent). */
export function compareSlots(a: SlotPlan, b: SlotPlan): number {
  return b.score - a.score || a.date.localeCompare(b.date) || a.start - b.start;
}

/**
 * Build the week view: the next 7 days that still have bookable slots (so late in the
 * evening "today" is skipped), each with its upcoming slots scored and the days ranked.
 * A day's score blends its best slot (60%) with its average (40%): one great slot is
 * enough for an open house, but a day that is good all day is more flexible.
 */
export function buildWeekPlan(forecast: Forecast, now: LocalNow, maxDays = 7): WeekPlan {
  const lastDate = addDays(now.date, maxDays + 1);
  const unranked: Omit<DayPlan, 'rank'>[] = [];

  for (const day of forecast.days) {
    if (day.date < now.date || day.date > lastDate || unranked.length >= maxDays) continue;

    const slots: SlotPlan[] = [];
    for (const { start, end } of SLOTS) {
      // Skip slots that have already started today.
      if (day.date === now.date && now.hour >= start) continue;
      const hours = hoursInSlot(forecast, day.date, start, end);
      if (hours.length < end - start) continue; // incomplete data: don't guess
      slots.push(scoreSlot(day.date, start, end, hours, day));
    }
    if (slots.length === 0) continue;

    const best = [...slots].sort(compareSlots)[0];
    const score = Math.round(0.6 * best.score + 0.4 * mean(slots.map((s) => s.score)));
    unranked.push({
      date: day.date,
      label: friendlyDate(day.date, now.date),
      weather: day,
      daytime: summarizeDaytime(forecast, day.date)!,
      slots,
      best,
      score,
      rating: ratingFor(score),
      reason: `Best ${best.label}: ${best.reason}`,
    });
  }

  const order = [...unranked].sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
  const days: DayPlan[] = unranked.map((d) => ({ ...d, rank: order.indexOf(d) + 1 }));
  const topSlots = days.flatMap((d) => d.slots).sort(compareSlots).slice(0, 3);

  return { days, topSlots };
}
