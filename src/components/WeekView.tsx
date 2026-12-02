'use client';

import { useState } from 'react';
import type { ForecastResponse } from '@/lib/api-types';
import type { DayPlan, SlotPlan } from '@/lib/recommend';
import { compareSlots } from '@/lib/recommend';
import { formatHour, friendlyDate, localHourOf } from '@/lib/time';
import { describeWeather } from '@/lib/weather-codes';
import { Button, Card, RATING_STYLES, RatingChip } from './ui';

export type BookTarget = { date: string; start: number };

export function WeekView({ data, onBook }: { data: ForecastResponse; onBook: (slot: BookTarget) => void }) {
  const [order, setOrder] = useState<'best' | 'date'>('best');
  const days = order === 'best' ? [...data.days].sort((a, b) => a.rank - b.rank) : data.days;

  return (
    <div className="space-y-5">
      <TopPicks slots={data.topSlots} today={data.today} onBook={onBook} />

      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">The week ahead</h2>
        <div role="group" aria-label="Sort days" className="flex rounded-xl bg-stone-200/70 p-1 text-sm">
          {(['best', 'date'] as const).map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={order === o}
              onClick={() => setOrder(o)}
              className={`min-h-9 rounded-lg px-3 font-medium transition ${
                order === o ? 'bg-white shadow-sm' : 'text-stone-600'
              }`}
            >
              {o === 'best' ? 'Best first' : 'By date'}
            </button>
          ))}
        </div>
      </div>

      <ol className="space-y-3">
        {days.map((day) => (
          <li key={day.date}>
            <DayCard day={day} showRank={order === 'best'} onBook={onBook} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function TopPicks({ slots, today, onBook }: { slots: SlotPlan[]; today: string; onBook: (s: BookTarget) => void }) {
  if (slots.length === 0) return null;
  const [best, ...rest] = slots;
  return (
    <Card className="overflow-hidden">
      <div className="bg-stone-900 p-4 text-white sm:p-5">
        <p className="text-xs font-semibold tracking-wider text-gold-100 uppercase">Best time this week</p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <p className="text-2xl font-bold">{friendlyDate(best.date, today)}</p>
          <p className="text-lg text-stone-300">{best.label}</p>
        </div>
        <p className="mt-1 text-stone-200">
          <span aria-hidden>{describeWeather(best.weatherCode).icon} </span>
          {best.reason}
        </p>
        <Button
          variant="secondary"
          className="mt-4 w-full sm:w-auto"
          onClick={() => onBook({ date: best.date, start: best.start })}
        >
          Book this slot
        </Button>
      </div>
      {rest.length > 0 && (
        <ul className="divide-y divide-stone-100">
          {rest.map((s, i) => (
            <li key={`${s.date}-${s.start}`} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <span className="w-5 text-sm font-bold text-stone-400">{i + 2}</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {friendlyDate(s.date, today)} · {s.label}
                </p>
                <p className="truncate text-sm text-stone-600">{s.reason}</p>
              </div>
              <RatingChip rating={s.rating} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function DayCard({ day, showRank, onBook }: { day: DayPlan; showRank: boolean; onBook: (s: BookTarget) => void }) {
  const [open, setOpen] = useState(day.rank === 1);
  const w = day.daytime;
  const weather = describeWeather(w.weatherCode);
  const slots = showRank ? [...day.slots].sort(compareSlots) : day.slots;

  return (
    <Card>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 p-4 text-left"
      >
        <div className={`mt-1 h-10 w-1.5 shrink-0 rounded-full ${RATING_STYLES[day.rating].bar}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {showRank && <span className="text-sm font-bold text-stone-400">#{day.rank}</span>}
            <h3 className="font-bold">{day.label}</h3>
            <RatingChip rating={day.rating} />
          </div>
          <p className="mt-0.5 text-sm text-stone-600">{day.reason}</p>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-500">
            <span>
              <span aria-hidden>{weather.icon} </span>
              {weather.label}
            </span>
            <span>
              {w.tempLow}°–{w.tempHigh}°C
            </span>
            <span>💧 {w.precipProbabilityMax}% rain</span>
            <span>💨 gusts {w.windGustsMax} km/h</span>
            <span>🌇 sunset {formatHour(localHourOf(day.weather.sunset))}</span>
            <span className="basis-full text-stone-400">10 AM – 6 PM conditions</span>
          </p>
        </div>
        <span aria-hidden className={`mt-1 text-stone-400 transition ${open ? 'rotate-180' : ''}`}>
          ▾
        </span>
      </button>

      {open && (
        <ul className="space-y-2 border-t border-stone-100 p-3">
          {slots.map((s) => (
            <li key={s.start} className="flex items-center gap-3 rounded-xl bg-stone-50 p-3">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${RATING_STYLES[s.rating].dot}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
                  {s.label} <RatingChip rating={s.rating} score={s.score} />
                </p>
                <p className="mt-0.5 text-sm text-stone-600">{s.reason}</p>
              </div>
              <Button variant="secondary" className="px-3" onClick={() => onBook({ date: s.date, start: s.start })}>
                Book
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
