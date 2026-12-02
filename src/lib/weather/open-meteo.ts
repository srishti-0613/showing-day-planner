import { z } from 'zod';
import type { City } from '../cities';
import { TIMEZONE } from '../time';
import type { DayWeather, Forecast, HourWeather } from './types';

const HOURLY = [
  'temperature_2m',
  'apparent_temperature',
  'precipitation_probability',
  'precipitation',
  'snowfall',
  'weather_code',
  'wind_speed_10m',
  'wind_gusts_10m',
  'cloud_cover',
] as const;

const DAILY = [
  'sunrise',
  'sunset',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_sum',
  'precipitation_probability_max',
  'weather_code',
  'wind_gusts_10m_max',
] as const;

/** 8 days so there are always 7 days with bookable daytime slots, even late in the evening. */
export const FORECAST_DAYS = 8;
const TIMEOUT_MS = 8000;

export class WeatherUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'WeatherUnavailableError';
  }
}

const num = z.number().nullable();
const responseSchema = z.object({
  timezone: z.string(),
  hourly: z.object({
    time: z.array(z.string()),
    ...Object.fromEntries(HOURLY.map((k) => [k, z.array(num)])),
  }),
  daily: z.object({
    time: z.array(z.string()),
    sunrise: z.array(z.string()),
    sunset: z.array(z.string()),
    ...Object.fromEntries(DAILY.filter((k) => k !== 'sunrise' && k !== 'sunset').map((k) => [k, z.array(num)])),
  }),
});

export function buildForecastUrl(city: City): string {
  const params = new URLSearchParams({
    latitude: String(city.latitude),
    longitude: String(city.longitude),
    timezone: TIMEZONE,
    forecast_days: String(FORECAST_DAYS),
    hourly: HOURLY.join(','),
    daily: DAILY.join(','),
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

/** Turn Open-Meteo's column arrays into rows, dropping hours with missing core values. */
export function normalizeForecast(citySlug: string, raw: unknown): Forecast {
  const parsed = responseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new WeatherUnavailableError('Open-Meteo returned an unexpected response shape');
  }
  const { hourly, daily, timezone } = parsed.data as unknown as {
    timezone: string;
    hourly: Record<string, (number | null)[]> & { time: string[] };
    daily: Record<string, (number | null)[]> & { time: string[]; sunrise: string[]; sunset: string[] };
  };
  if (timezone !== TIMEZONE) {
    throw new WeatherUnavailableError(`Expected ${TIMEZONE} times, got ${timezone}`);
  }

  const hours: HourWeather[] = [];
  hourly.time.forEach((time, i) => {
    const temperature = hourly.temperature_2m[i];
    if (temperature === null || temperature === undefined) return; // no data for this hour
    hours.push({
      time,
      temperature,
      feelsLike: hourly.apparent_temperature[i] ?? temperature,
      precipProbability: hourly.precipitation_probability[i] ?? 0,
      precipitation: hourly.precipitation[i] ?? 0,
      snowfall: hourly.snowfall[i] ?? 0,
      weatherCode: hourly.weather_code[i] ?? 0,
      windSpeed: hourly.wind_speed_10m[i] ?? 0,
      windGusts: hourly.wind_gusts_10m[i] ?? hourly.wind_speed_10m[i] ?? 0,
      cloudCover: hourly.cloud_cover[i] ?? 0,
    });
  });

  const days: DayWeather[] = daily.time.map((date, i) => ({
    date,
    sunrise: daily.sunrise[i],
    sunset: daily.sunset[i],
    tempMax: daily.temperature_2m_max[i] ?? NaN,
    tempMin: daily.temperature_2m_min[i] ?? NaN,
    precipSum: daily.precipitation_sum[i] ?? 0,
    precipProbabilityMax: daily.precipitation_probability_max[i] ?? 0,
    weatherCode: daily.weather_code[i] ?? 0,
    windGustsMax: daily.wind_gusts_10m_max[i] ?? 0,
  }));

  if (hours.length === 0 || days.length === 0) {
    throw new WeatherUnavailableError('Open-Meteo returned no forecast data');
  }
  return { citySlug, timezone, hours, days };
}

export async function fetchOpenMeteo(city: City, fetchImpl: typeof fetch = fetch): Promise<Forecast> {
  let res: Response;
  try {
    res = await fetchImpl(buildForecastUrl(city), {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new WeatherUnavailableError('Could not reach Open-Meteo (network error or timeout)', { cause: err });
  }
  if (!res.ok) {
    throw new WeatherUnavailableError(`Open-Meteo responded with HTTP ${res.status}`);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch (err) {
    throw new WeatherUnavailableError('Open-Meteo returned invalid JSON', { cause: err });
  }
  return normalizeForecast(city.slug, body);
}
