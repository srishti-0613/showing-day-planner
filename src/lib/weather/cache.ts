import type { City } from '../cities';
import { WeatherUnavailableError } from './open-meteo';
import type { Forecast, ForecastResult } from './types';

/**
 * How long a cached forecast is used before asking Open-Meteo again.
 * Forecast models update every 1–6 hours and agents plan days ahead, so an hour-old
 * forecast is just as useful. This caps Open-Meteo traffic at ~24 calls per city per
 * day, no matter how many agents use the app.
 */
export const FRESH_FOR_MS = 60 * 60 * 1000;

/**
 * If Open-Meteo is down, we keep showing the last good forecast (clearly labelled with
 * its age) for up to this long. Beyond that it is too old to plan with, so we show an
 * error instead of misleading data.
 */
export const STALE_USABLE_FOR_MS = 12 * 60 * 60 * 1000;

export interface CachedForecast {
  forecast: Forecast;
  fetchedAt: string;
}

export interface ForecastStore {
  get(citySlug: string): Promise<CachedForecast | null>;
  put(citySlug: string, entry: CachedForecast): Promise<void>;
}

export interface ForecastDeps {
  store: ForecastStore;
  fetchLive: (city: City) => Promise<Forecast>;
  now?: () => number;
}

/**
 * Cache-aside lookup:
 *   1. fresh row in Supabase      -> use it            (no Open-Meteo call)
 *   2. missing or older than 1 h  -> call Open-Meteo, save, use it
 *   3. Open-Meteo fails           -> fall back to the stale row if under 12 h old
 *   4. nothing usable             -> WeatherUnavailableError (the UI shows a friendly error)
 * A Supabase outage never blocks the page: reads and writes that fail are logged and skipped.
 */
export async function getForecast(city: City, deps: ForecastDeps): Promise<ForecastResult> {
  const now = deps.now ?? Date.now;

  let cached: CachedForecast | null = null;
  try {
    cached = await deps.store.get(city.slug);
  } catch (err) {
    console.error(`Weather cache read failed for ${city.slug}:`, err);
  }

  const age = cached ? now() - Date.parse(cached.fetchedAt) : Infinity;
  if (cached && age >= 0 && age < FRESH_FOR_MS) {
    return { forecast: cached.forecast, fetchedAt: cached.fetchedAt, source: 'cache' };
  }

  try {
    const forecast = await deps.fetchLive(city);
    const fetchedAt = new Date(now()).toISOString();
    try {
      await deps.store.put(city.slug, { forecast, fetchedAt });
    } catch (err) {
      console.error(`Weather cache write failed for ${city.slug}:`, err);
    }
    return { forecast, fetchedAt, source: 'live' };
  } catch (err) {
    console.error(`Open-Meteo fetch failed for ${city.slug}:`, err);
    if (cached && age < STALE_USABLE_FOR_MS) {
      return { forecast: cached.forecast, fetchedAt: cached.fetchedAt, source: 'stale' };
    }
    throw err instanceof WeatherUnavailableError
      ? err
      : new WeatherUnavailableError('Weather data is unavailable', { cause: err });
  }
}
