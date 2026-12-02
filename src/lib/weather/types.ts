/** Weather for one hour, in Toronto local time. */
export interface HourWeather {
  /** Local wall-clock time, e.g. "2026-12-03T14:00" */
  time: string;
  temperature: number;
  feelsLike: number;
  /** 0–100 */
  precipProbability: number;
  /** mm of rain + melted snow in the hour */
  precipitation: number;
  /** cm */
  snowfall: number;
  weatherCode: number;
  /** km/h */
  windSpeed: number;
  /** km/h */
  windGusts: number;
  /** 0–100 */
  cloudCover: number;
}

export interface DayWeather {
  date: string;
  sunrise: string;
  sunset: string;
  tempMax: number;
  tempMin: number;
  precipSum: number;
  precipProbabilityMax: number;
  weatherCode: number;
  windGustsMax: number;
}

export interface Forecast {
  citySlug: string;
  timezone: string;
  hours: HourWeather[];
  days: DayWeather[];
}

/** A forecast plus where it came from, so the UI can be honest about freshness. */
export interface ForecastResult {
  forecast: Forecast;
  /** ISO timestamp of when Open-Meteo was actually called */
  fetchedAt: string;
  /** live = just fetched; cache = fresh cached copy; stale = fallback because Open-Meteo failed */
  source: 'live' | 'cache' | 'stale';
}
