'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch, type ForecastResponse, type ShowingsResponse } from '@/lib/api-types';
import { CITIES, DEFAULT_CITY, findCity } from '@/lib/cities';
import { torontoNow } from '@/lib/time';
import { BookingSheet } from './BookingSheet';
import { SavedShowings } from './SavedShowings';
import { Button, Notice, Skeleton, timeAgo } from './ui';
import { WeekView, type BookTarget } from './WeekView';

const CITY_KEY = 'sdp.city';

type ForecastState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: ForecastResponse };

type ShowingsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; showings: ShowingsResponse['showings']; today: string };

export function Planner() {
  const [city, setCity] = useState<string>(DEFAULT_CITY);
  const [tab, setTab] = useState<'plan' | 'saved'>('plan');
  const [forecast, setForecast] = useState<ForecastState>({ status: 'loading' });
  const [showings, setShowings] = useState<ShowingsState>({ status: 'loading' });
  const [booking, setBooking] = useState<BookTarget | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Restore the last city (URL ?city= wins, then localStorage) after mount.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('city');
    const saved = findCity(fromUrl)?.slug ?? findCity(localStorage.getItem(CITY_KEY))?.slug;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from browser storage
    if (saved) setCity(saved);
  }, []);

  const loadForecast = useCallback(async (slug: string) => {
    setForecast({ status: 'loading' });
    try {
      const data = await apiFetch<ForecastResponse>(`/api/forecast?city=${slug}`);
      setForecast({ status: 'ready', data });
    } catch (err) {
      setForecast({ status: 'error', message: err instanceof Error ? err.message : 'Please try again.' });
    }
  }, []);

  const loadShowings = useCallback(async () => {
    setShowings((s) => (s.status === 'ready' ? s : { status: 'loading' }));
    try {
      const data = await apiFetch<ShowingsResponse>('/api/showings', { cache: 'no-store' });
      setShowings({ status: 'ready', showings: data.showings, today: data.today });
    } catch (err) {
      setShowings({ status: 'error', message: err instanceof Error ? err.message : 'Please try again.' });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetching on city change
    void loadForecast(city);
    localStorage.setItem(CITY_KEY, city);
    const url = new URL(window.location.href);
    url.searchParams.set('city', city);
    window.history.replaceState(null, '', url);
  }, [city, loadForecast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    void loadShowings();
  }, [loadShowings]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Keep the selected city pill visible in the horizontally scrolling picker.
  useEffect(() => {
    document.querySelector(`[data-city="${city}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [city]);

  const showingCount = showings.status === 'ready' ? showings.showings.length : null;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-4 pb-24 sm:pt-8">
      <header>
        <p className="text-xs font-semibold tracking-wider text-gold-600 uppercase">Showing Day Planner</p>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">When should you show the home?</h1>
        <p className="mt-1 text-stone-600">Pick a city to see the best days and times this week, based on the forecast.</p>
      </header>

      <nav className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1" aria-label="City">
        {CITIES.map((c) => (
          <button
            key={c.slug}
            data-city={c.slug}
            type="button"
            onClick={() => setCity(c.slug)}
            aria-pressed={city === c.slug}
            className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold ring-1 transition ${
              city === c.slug ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white text-stone-700 ring-stone-300 hover:bg-stone-50'
            }`}
          >
            {c.name}
          </button>
        ))}
      </nav>

      <div role="tablist" aria-label="View" className="mt-4 grid grid-cols-2 rounded-2xl bg-stone-200/70 p-1">
        {(
          [
            ['plan', 'Plan'],
            ['saved', `Saved showings${showingCount !== null ? ` (${showingCount})` : ''}`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => {
              setTab(key);
              if (key === 'saved') void loadShowings();
            }}
            className={`min-h-11 rounded-xl text-sm font-semibold transition ${tab === key ? 'bg-white shadow-sm' : 'text-stone-600'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <main className="mt-5">
        {tab === 'plan' ? (
          <ForecastPanel state={forecast} onRetry={() => loadForecast(city)} onBook={setBooking} />
        ) : (
          <SavedShowings state={showings} onRetry={loadShowings} onChanged={loadShowings} />
        )}
      </main>

      <footer className="mt-10 text-center text-xs text-stone-500">
        All times are Toronto time. Weather data by{' '}
        <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>
        .
      </footer>

      {booking && (
        <BookingSheet
          citySlug={city}
          initial={booking}
          forecast={forecast.status === 'ready' ? forecast.data : null}
          today={forecast.status === 'ready' ? forecast.data.today : torontoNow().date}
          onClose={() => setBooking(null)}
          onSaved={() => {
            setBooking(null);
            setToast('Showing saved. Your team can see it under Saved showings.');
            void loadShowings();
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-2xl bg-stone-900 px-4 py-3 text-sm text-white shadow-lg"
        >
          ✅ {toast}
        </div>
      )}
    </div>
  );
}

function ForecastPanel({
  state,
  onRetry,
  onBook,
}: {
  state: ForecastState;
  onRetry: () => void;
  onBook: (slot: BookTarget) => void;
}) {
  if (state.status === 'loading') {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading forecast">
        <p className="text-sm text-stone-500">Checking the forecast…</p>
        <Skeleton className="h-48" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <Notice tone="error" title="Weather forecast unavailable" action={<Button onClick={onRetry}>Try again</Button>}>
        <p>{state.message}</p>
        <p className="mt-1">Your saved showings are safe, and you can still view them on the Saved showings tab.</p>
      </Notice>
    );
  }

  const { data } = state;
  return (
    <div className="space-y-4">
      {data.source === 'stale' ? (
        <Notice tone="warning" title="Showing an earlier forecast">
          Live weather is temporarily unavailable, so this is the forecast from {timeAgo(data.fetchedAt)}. It will
          update automatically when the service is back.
        </Notice>
      ) : (
        <p className="text-xs text-stone-500">
          {data.city.name} forecast · updated {timeAgo(data.fetchedAt)}
        </p>
      )}

      {data.days.length === 0 ? (
        <Notice tone="info" title="No forecast for the coming days">
          The weather service didn&apos;t return any daytime forecast for {data.city.name}. Please try again later.
        </Notice>
      ) : (
        <WeekView data={data} onBook={onBook} />
      )}
    </div>
  );
}
