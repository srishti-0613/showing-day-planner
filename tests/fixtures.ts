import type { DayWeather, Forecast, HourWeather } from '@/lib/weather/types';

/** A pleasant hour: dry, 18°C, light wind, some cloud. Override what each test cares about. */
export function hour(time: string, overrides: Partial<HourWeather> = {}): HourWeather {
  return {
    time,
    temperature: 18,
    feelsLike: 18,
    precipProbability: 0,
    precipitation: 0,
    snowfall: 0,
    weatherCode: 2,
    windSpeed: 8,
    windGusts: 15,
    cloudCover: 50,
    ...overrides,
  };
}

export function day(date: string, overrides: Partial<DayWeather> = {}): DayWeather {
  return {
    date,
    sunrise: `${date}T07:00`,
    sunset: `${date}T19:30`,
    tempMax: 20,
    tempMin: 10,
    precipSum: 0,
    precipProbabilityMax: 0,
    weatherCode: 2,
    windGustsMax: 20,
    ...overrides,
  };
}

/** The hours inside a slot, e.g. slotHours('2026-12-03', 10, 12) -> 10:00 and 11:00. */
export function slotHours(date: string, start: number, end: number, overrides: Partial<HourWeather> = {}): HourWeather[] {
  const hours: HourWeather[] = [];
  for (let h = start; h < end; h++) hours.push(hour(`${date}T${String(h).padStart(2, '0')}:00`, overrides));
  return hours;
}

/**
 * A full forecast: `numDays` days of 24 hourly rows each starting at `startDate`.
 * `tweak(date, hour)` lets a test change specific hours.
 */
export function forecast(
  startDate: string,
  numDays: number,
  tweak: (date: string, hour: number) => Partial<HourWeather> = () => ({}),
  dayOverrides: (date: string) => Partial<DayWeather> = () => ({}),
): Forecast {
  const days: DayWeather[] = [];
  const hours: HourWeather[] = [];
  for (let i = 0; i < numDays; i++) {
    const d = new Date(`${startDate}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    const date = d.toISOString().slice(0, 10);
    days.push(day(date, dayOverrides(date)));
    for (let h = 0; h < 24; h++) hours.push(hour(`${date}T${String(h).padStart(2, '0')}:00`, tweak(date, h)));
  }
  return { citySlug: 'toronto', timezone: 'America/Toronto', hours, days };
}
