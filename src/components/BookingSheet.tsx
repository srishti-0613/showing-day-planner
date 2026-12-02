'use client';

import { useEffect, useRef, useState } from 'react';
import { apiFetch, FriendlyError, type ForecastResponse } from '@/lib/api-types';
import { CITIES } from '@/lib/cities';
import { SLOTS } from '@/lib/recommend';
import { addDays, formatHour } from '@/lib/time';
import { MAX_DAYS_AHEAD } from '@/lib/showings';
import { Button, RatingChip } from './ui';

const AGENT_KEY = 'sdp.agentName';

interface Props {
  citySlug: string;
  initial: { date: string; start: number };
  forecast: ForecastResponse | null;
  today: string;
  onClose: () => void;
  onSaved: () => void;
}

export function BookingSheet({ citySlug, initial, forecast, today, onClose, onSaved }: Props) {
  const [address, setAddress] = useState('');
  const [agentName, setAgentName] = useState(() =>
    typeof window === 'undefined' ? '' : (localStorage.getItem(AGENT_KEY) ?? ''),
  );
  const [city, setCity] = useState(citySlug);
  const [date, setDate] = useState(initial.date);
  const [slotStart, setSlotStart] = useState(initial.start);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const firstInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstInput.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Show the rating of each slot for the chosen date when we have it (same city only).
  const day = city === forecast?.city.slug ? forecast.days.find((d) => d.date === date) : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFields({});
    try {
      await apiFetch('/api/showings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, agentName, city, date, slotStart }),
      });
      localStorage.setItem(AGENT_KEY, agentName.trim());
      onSaved();
    } catch (err) {
      const fe = err instanceof FriendlyError ? err : new FriendlyError('Something went wrong. Please try again.');
      setError(fe.message);
      setFields(fe.fields ?? {});
    } finally {
      setSaving(false);
    }
  }

  const input =
    'mt-1 block w-full min-h-11 rounded-xl border-0 bg-white px-3 text-base ring-1 ring-stone-300 focus:ring-2 focus:ring-gold-500';
  const fieldError = (name: string) =>
    fields[name] ? (
      <p id={`${name}-error`} className="mt-1 text-sm text-red-700">
        {fields[name]}
      </p>
    ) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="book-title">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-stone-900/50" onClick={onClose} />
      <form
        onSubmit={submit}
        noValidate
        className="relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-stone-50 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:max-w-md sm:rounded-3xl"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-stone-300 sm:hidden" aria-hidden />
        <h2 id="book-title" className="text-xl font-bold">
          Save a showing
        </h2>
        <p className="mt-1 text-sm text-stone-600">Your team will see it in Saved showings, with weather alerts.</p>

        <div className="mt-5 space-y-4">
          <label className="block text-sm font-medium">
            Property address
            <input
              ref={firstInput}
              className={input}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="123 Main St"
              autoComplete="street-address"
              aria-invalid={!!fields.address}
              aria-describedby={fields.address ? 'address-error' : undefined}
            />
            {fieldError('address')}
          </label>

          <label className="block text-sm font-medium">
            Your name
            <input
              className={input}
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              placeholder="Agent name"
              autoComplete="name"
              aria-invalid={!!fields.agentName}
              aria-describedby={fields.agentName ? 'agentName-error' : undefined}
            />
            {fieldError('agentName')}
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">
              City
              <select className={input} value={city} onChange={(e) => setCity(e.target.value)}>
                {CITIES.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
              {fieldError('city')}
            </label>
            <label className="block text-sm font-medium">
              Date
              <input
                type="date"
                className={input}
                value={date}
                min={today}
                max={addDays(today, MAX_DAYS_AHEAD)}
                onChange={(e) => setDate(e.target.value)}
                aria-invalid={!!fields.date}
              />
              {fieldError('date')}
            </label>
          </div>

          <fieldset>
            <legend className="text-sm font-medium">Time</legend>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {SLOTS.map((s) => {
                const plan = day?.slots.find((p) => p.start === s.start);
                const selected = slotStart === s.start;
                return (
                  <label
                    key={s.start}
                    className={`flex min-h-14 cursor-pointer flex-col justify-center rounded-xl px-3 py-2 text-sm ring-1 transition ${
                      selected ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white ring-stone-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="slot"
                      className="sr-only"
                      checked={selected}
                      onChange={() => setSlotStart(s.start)}
                    />
                    <span className="font-semibold">
                      {formatHour(s.start)} – {formatHour(s.end)}
                    </span>
                    {plan && (
                      <span className="mt-1">
                        <RatingChip rating={plan.rating} />
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            {fieldError('slotStart')}
          </fieldset>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
            {error}
          </p>
        )}

        <div className="mt-6 flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="flex-1" disabled={saving}>
            {saving ? 'Saving…' : 'Save showing'}
          </Button>
        </div>
      </form>
    </div>
  );
}
