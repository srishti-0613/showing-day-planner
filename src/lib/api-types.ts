import type { DayPlan, SlotPlan } from './recommend';
import type { ShowingCheck, ShowingRow } from './showings';

/** Shapes returned by our own API routes (shared by the server and the browser). */
export interface ForecastResponse {
  city: { slug: string; name: string };
  today: string;
  fetchedAt: string;
  source: 'live' | 'cache' | 'stale';
  days: DayPlan[];
  topSlots: SlotPlan[];
}

export interface SavedShowing extends ShowingRow {
  city_name: string;
  check: ShowingCheck;
}

export interface ShowingsResponse {
  today: string;
  showings: SavedShowing[];
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: Record<string, string> };
}

/** fetch() wrapper: timeout, and a friendly message for every failure mode. */
export async function apiFetch<T>(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(init?.timeoutMs ?? 15000) });
  } catch (err) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new FriendlyError("You're offline. Check your connection and try again.");
    }
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      throw new FriendlyError('This is taking longer than usual. Please try again.');
    }
    throw new FriendlyError("We couldn't reach the server. Please try again.");
  }
  if (res.status === 204) return undefined as T;

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // fall through
  }
  if (!res.ok) {
    const err = (body as ApiErrorBody | null)?.error;
    throw new FriendlyError(err?.message ?? 'Something went wrong. Please try again.', err?.details, res.status);
  }
  return body as T;
}

export class FriendlyError extends Error {
  constructor(
    message: string,
    public readonly fields?: Record<string, string>,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'FriendlyError';
  }
}
