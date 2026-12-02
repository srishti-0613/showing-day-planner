'use client';

import { useState } from 'react';
import { apiFetch, FriendlyError, type SavedShowing } from '@/lib/api-types';
import { RATING_LABEL } from '@/lib/recommend';
import type { ShowingAlert } from '@/lib/showings';
import { formatHour, friendlyDate } from '@/lib/time';
import { Button, Card, Notice, RatingChip, Skeleton } from './ui';

const ALERT_STYLE: Record<ShowingAlert, { box: string; icon: string }> = {
  turned_bad: { box: 'bg-red-50 text-red-900 ring-red-200', icon: '⚠️' },
  poor: { box: 'bg-red-50 text-red-900 ring-red-200', icon: '⚠️' },
  worse: { box: 'bg-amber-50 text-amber-900 ring-amber-200', icon: '📉' },
  ok: { box: 'bg-emerald-50 text-emerald-900 ring-emerald-200', icon: '✅' },
  no_forecast: { box: 'bg-stone-100 text-stone-700 ring-stone-200', icon: '🗓️' },
};

const NEEDS_ATTENTION: ShowingAlert[] = ['turned_bad', 'poor', 'worse'];

interface Props {
  state: { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; showings: SavedShowing[]; today: string };
  onRetry: () => void;
  onChanged: () => void;
}

export function SavedShowings({ state, onRetry, onChanged }: Props) {
  if (state.status === 'loading') {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading saved showings">
        <Skeleton className="h-36" />
        <Skeleton className="h-36" />
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <Notice tone="error" title="Saved showings didn't load" action={<Button onClick={onRetry}>Try again</Button>}>
        {state.message}
      </Notice>
    );
  }
  if (state.showings.length === 0) {
    return (
      <Notice tone="info" title="No upcoming showings yet">
        Pick a good time on the Plan tab and tap <strong>Book</strong> to save one for the team.
      </Notice>
    );
  }

  const flagged = state.showings.filter((s) => NEEDS_ATTENTION.includes(s.check.alert)).length;
  return (
    <div className="space-y-3">
      {flagged > 0 && (
        <Notice tone="warning" title={`${flagged} showing${flagged === 1 ? ' needs' : 's need'} attention`}>
          The weather forecast is bad or has got worse since booking. Consider moving these.
        </Notice>
      )}
      <ul className="space-y-3">
        {state.showings.map((s) => (
          <li key={s.id}>
            <ShowingCard showing={s} today={state.today} onChanged={onChanged} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ShowingCard({ showing: s, today, onChanged }: { showing: SavedShowing; today: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const style = ALERT_STYLE[s.check.alert];
  const current = s.check.current;

  async function cancel() {
    if (!confirm(`Cancel the showing at ${s.address}?`)) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/showings/${s.id}`, { method: 'DELETE' });
      onChanged();
    } catch (err) {
      // Already gone (e.g. a teammate cancelled it): just refresh.
      if (err instanceof FriendlyError && err.status === 404) onChanged();
      else setError(err instanceof Error ? err.message : 'Could not cancel. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-stone-500">
            {friendlyDate(s.showing_date, today)} · {formatHour(s.slot_start)} – {formatHour(s.slot_start + 2)}
          </p>
          <h3 className="mt-0.5 font-bold break-words">{s.address}</h3>
          <p className="text-sm text-stone-600">
            {s.city_name} · {s.agent_name}
          </p>
        </div>
        {current && <RatingChip rating={current.rating} score={current.score} />}
      </div>

      <div className={`mt-3 rounded-xl p-3 text-sm ring-1 ${style.box}`}>
        <p className="font-semibold">
          <span aria-hidden>{style.icon} </span>
          {s.check.headline}
        </p>
        {current && <p className="mt-0.5">Now: {current.reason}</p>}
        {s.booked_reason && s.check.alert !== 'ok' && (
          <p className="mt-0.5 opacity-80">
            When booked: {s.booked_reason}
            {s.booked_rating && ` (${RATING_LABEL[s.booked_rating]})`}
          </p>
        )}
        {s.check.alert === 'no_forecast' && !current && (
          <p className="mt-0.5 opacity-80">We&apos;ll check the weather once the forecast covers this date.</p>
        )}
      </div>

      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      <div className="mt-3 flex justify-end">
        <Button variant="ghost" onClick={cancel} disabled={busy}>
          {busy ? 'Cancelling…' : 'Cancel showing'}
        </Button>
      </div>
    </Card>
  );
}
