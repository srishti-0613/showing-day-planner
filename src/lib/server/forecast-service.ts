import 'server-only';
import type { City } from '../cities';
import { getForecast, type CachedForecast, type ForecastStore } from '../weather/cache';
import { fetchOpenMeteo, WeatherUnavailableError } from '../weather/open-meteo';
import type { ForecastResult } from '../weather/types';
import { supabaseAdmin } from './supabase';

/** weather_cache table: one row per city, overwritten on each refresh. */
export const supabaseForecastStore: ForecastStore = {
  async get(citySlug) {
    const { data, error } = await supabaseAdmin()
      .from('weather_cache')
      .select('forecast, fetched_at')
      .eq('city_slug', citySlug)
      .maybeSingle();
    if (error) throw error;
    return data ? ({ forecast: data.forecast, fetchedAt: data.fetched_at } as CachedForecast) : null;
  },
  async put(citySlug, entry) {
    const { error } = await supabaseAdmin()
      .from('weather_cache')
      .upsert({ city_slug: citySlug, forecast: entry.forecast, fetched_at: entry.fetchedAt });
    if (error) throw error;
  },
};

/**
 * Set SIMULATE_WEATHER_OUTAGE=true to make every Open-Meteo call fail, to demo the
 * stale-cache fallback and error states without touching the network.
 */
function fetchLive(city: City) {
  if (process.env.SIMULATE_WEATHER_OUTAGE === 'true') {
    return Promise.reject(new WeatherUnavailableError('Simulated Open-Meteo outage'));
  }
  return fetchOpenMeteo(city);
}

/**
 * Concurrent requests for the same city on one server instance share a single lookup,
 * so a burst of page loads right after the cache expires triggers one Open-Meteo call.
 */
const inFlight = new Map<string, Promise<ForecastResult>>();

export function getCityForecast(city: City): Promise<ForecastResult> {
  const existing = inFlight.get(city.slug);
  if (existing) return existing;
  const promise = getForecast(city, { store: supabaseForecastStore, fetchLive }).finally(
    () => inFlight.delete(city.slug),
  );
  inFlight.set(city.slug, promise);
  return promise;
}
