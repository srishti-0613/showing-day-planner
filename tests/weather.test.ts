import { describe, expect, it, vi } from 'vitest';
import { CITIES } from '@/lib/cities';
import { addDays, formatHour, friendlyDate, localHourOf, torontoNow } from '@/lib/time';
import { FRESH_FOR_MS, getForecast, STALE_USABLE_FOR_MS, type CachedForecast, type ForecastStore } from '@/lib/weather/cache';
import { buildForecastUrl, fetchOpenMeteo, normalizeForecast, WeatherUnavailableError } from '@/lib/weather/open-meteo';
import { forecast } from './fixtures';

const toronto = CITIES.find((c) => c.slug === 'toronto')!;

describe('Toronto time', () => {
  it('converts UTC instants to Toronto wall-clock time (EST, winter)', () => {
    // 03:30 UTC on Dec 3 is still 10:30 PM on Dec 2 in Toronto.
    expect(torontoNow(new Date('2026-12-03T03:30:00Z'))).toEqual({ date: '2026-12-02', hour: 22.5 });
    expect(torontoNow(new Date('2026-12-03T15:00:00Z'))).toEqual({ date: '2026-12-03', hour: 10 });
  });

  it('handles daylight saving time (EDT, summer)', () => {
    expect(torontoNow(new Date('2026-07-01T14:00:00Z'))).toEqual({ date: '2026-07-01', hour: 10 });
  });

  it('reads Open-Meteo local times without timezone conversion', () => {
    expect(localHourOf('2026-12-03T16:41')).toBeCloseTo(16.683, 2);
    expect(formatHour(16.683)).toBe('4:41 PM');
    expect(formatHour(12)).toBe('12 PM');
    expect(formatHour(10)).toBe('10 AM');
  });

  it('formats dates as calendar dates', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(friendlyDate('2026-12-03', '2026-12-03')).toBe('Today');
    expect(friendlyDate('2026-12-04', '2026-12-03')).toBe('Tomorrow');
    expect(friendlyDate('2026-12-06', '2026-12-03')).toBe('Sun, Dec 6');
  });
});

describe('Open-Meteo client', () => {
  it('asks for Toronto-local times and 8 days', () => {
    const url = new URL(buildForecastUrl(toronto));
    expect(url.searchParams.get('timezone')).toBe('America/Toronto');
    expect(url.searchParams.get('forecast_days')).toBe('8');
  });

  const raw = {
    timezone: 'America/Toronto',
    hourly: {
      time: ['2026-12-03T10:00', '2026-12-03T11:00'],
      temperature_2m: [5, null],
      apparent_temperature: [2, null],
      precipitation_probability: [null, 10],
      precipitation: [0, 0],
      snowfall: [0, 0],
      weather_code: [3, 3],
      wind_speed_10m: [10, 10],
      wind_gusts_10m: [20, 20],
      cloud_cover: [90, 90],
    },
    daily: {
      time: ['2026-12-03'],
      sunrise: ['2026-12-03T07:33'],
      sunset: ['2026-12-03T16:41'],
      temperature_2m_max: [7],
      temperature_2m_min: [1],
      precipitation_sum: [0],
      precipitation_probability_max: [10],
      weather_code: [3],
      wind_gusts_10m_max: [30],
    },
  };

  it('normalises columns into rows, dropping hours with no temperature and defaulting other nulls', () => {
    const f = normalizeForecast('toronto', raw);
    expect(f.hours).toHaveLength(1);
    expect(f.hours[0]).toMatchObject({ time: '2026-12-03T10:00', temperature: 5, feelsLike: 2, precipProbability: 0 });
    expect(f.days[0].sunset).toBe('2026-12-03T16:41');
  });

  it('rejects unexpected shapes and wrong timezones', () => {
    expect(() => normalizeForecast('toronto', { error: true, reason: 'bad' })).toThrow(WeatherUnavailableError);
    expect(() => normalizeForecast('toronto', { ...raw, timezone: 'GMT' })).toThrow(/America\/Toronto/);
  });

  it('turns HTTP errors and network failures into WeatherUnavailableError', async () => {
    const http500 = vi.fn(async () => new Response('oops', { status: 500 }));
    await expect(fetchOpenMeteo(toronto, http500 as unknown as typeof fetch)).rejects.toThrow(/HTTP 500/);
    const offline = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(fetchOpenMeteo(toronto, offline as unknown as typeof fetch)).rejects.toThrow(WeatherUnavailableError);
  });
});

describe('getForecast caching', () => {
  const T0 = Date.parse('2026-12-03T15:00:00Z');
  const sample = forecast('2026-12-03', 8);

  function memoryStore(initial?: CachedForecast): ForecastStore & { entry?: CachedForecast } {
    const store = {
      entry: initial,
      get: vi.fn(async () => store.entry ?? null),
      put: vi.fn(async (_slug: string, e: CachedForecast) => {
        store.entry = e;
      }),
    };
    return store;
  }

  it('calls Open-Meteo on a cold cache and saves the result', async () => {
    const store = memoryStore();
    const fetchLive = vi.fn(async () => sample);
    const r = await getForecast(toronto, { store, fetchLive, now: () => T0 });
    expect(r.source).toBe('live');
    expect(fetchLive).toHaveBeenCalledTimes(1);
    expect(store.put).toHaveBeenCalledTimes(1);
  });

  it('serves a fresh cached copy without calling Open-Meteo', async () => {
    const store = memoryStore({ forecast: sample, fetchedAt: new Date(T0 - FRESH_FOR_MS + 60_000).toISOString() });
    const fetchLive = vi.fn(async () => sample);
    const r = await getForecast(toronto, { store, fetchLive, now: () => T0 });
    expect(r.source).toBe('cache');
    expect(fetchLive).not.toHaveBeenCalled();
  });

  it('refreshes once the cache is older than an hour', async () => {
    const store = memoryStore({ forecast: sample, fetchedAt: new Date(T0 - FRESH_FOR_MS - 1).toISOString() });
    const fetchLive = vi.fn(async () => sample);
    const r = await getForecast(toronto, { store, fetchLive, now: () => T0 });
    expect(r.source).toBe('live');
    expect(r.fetchedAt).toBe(new Date(T0).toISOString());
  });

  it('falls back to the stale copy when Open-Meteo is down', async () => {
    const fetchedAt = new Date(T0 - 3 * 60 * 60 * 1000).toISOString();
    const store = memoryStore({ forecast: sample, fetchedAt });
    const fetchLive = vi.fn(async () => {
      throw new WeatherUnavailableError('down');
    });
    const r = await getForecast(toronto, { store, fetchLive, now: () => T0 });
    expect(r).toMatchObject({ source: 'stale', fetchedAt });
  });

  it('gives up (error state) when the only copy is too old to trust', async () => {
    const store = memoryStore({ forecast: sample, fetchedAt: new Date(T0 - STALE_USABLE_FOR_MS - 1).toISOString() });
    const fetchLive = vi.fn(async () => {
      throw new Error('down');
    });
    await expect(getForecast(toronto, { store, fetchLive, now: () => T0 })).rejects.toThrow(WeatherUnavailableError);
  });

  it('still works when Supabase is down (reads and writes fail)', async () => {
    const store: ForecastStore = {
      get: vi.fn(async () => {
        throw new Error('db down');
      }),
      put: vi.fn(async () => {
        throw new Error('db down');
      }),
    };
    const r = await getForecast(toronto, { store, fetchLive: async () => sample, now: () => T0 });
    expect(r.source).toBe('live');
  });
});
