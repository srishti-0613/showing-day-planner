import { describe, expect, it } from 'vitest';
import { scoreSlot, type SlotPlan } from '@/lib/recommend';
import { checkShowing, showingInputSchema } from '@/lib/showings';
import { day, slotHours } from './fixtures';

const D = '2026-12-05';
const slotWith = (overrides: Parameters<typeof slotHours>[3]): SlotPlan =>
  scoreSlot(D, 12, 14, slotHours(D, 12, 14, overrides), day(D));

const great = slotWith({});
const fair = slotWith({ precipProbability: 50, temperature: 3, feelsLike: 3 });
const poor = slotWith({ precipProbability: 90, precipitation: 4, weatherCode: 63, windGusts: 55 });

describe('checkShowing: flags showings whose forecast turned bad', () => {
  it('flags a showing that was Great when booked and is now Poor', () => {
    expect(great.rating).toBe('great');
    expect(poor.rating).toBe('poor');
    const check = checkShowing({ score: great.score, rating: 'great' }, poor);
    expect(check.alert).toBe('turned_bad');
    expect(check.headline).toBe('Forecast turned bad: was Great, now Poor');
  });

  it('flags a big drop even if it is not Poor yet', () => {
    expect(fair.rating).toBe('fair');
    expect(checkShowing({ score: great.score, rating: 'great' }, fair).alert).toBe('worse');
  });

  it('does not flag small changes', () => {
    const slightlyWorse = slotWith({ precipProbability: 25 });
    expect(checkShowing({ score: great.score, rating: 'great' }, slightlyWorse).alert).toBe('ok');
  });

  it('still warns when it was already Poor at booking (but does not say "turned bad")', () => {
    expect(checkShowing({ score: poor.score, rating: 'poor' }, poor).alert).toBe('poor');
  });

  it('warns about Poor weather for showings saved while weather was unavailable (no snapshot)', () => {
    expect(checkShowing({ score: null, rating: null }, poor).alert).toBe('poor');
    expect(checkShowing({ score: null, rating: null }, great).alert).toBe('ok');
  });

  it('reports no forecast for showings beyond the forecast range', () => {
    expect(checkShowing({ score: null, rating: null }, null)).toMatchObject({ alert: 'no_forecast', current: null });
  });
});

describe('showingInputSchema', () => {
  const now = { date: '2026-12-03', hour: 13 };
  const valid = { address: ' 12  Queen St W ', agentName: 'Aman Gill', city: 'brampton', date: '2026-12-05', slotStart: 14 };

  it('accepts and tidies a valid showing', () => {
    expect(showingInputSchema(now).parse(valid)).toEqual({ ...valid, address: '12 Queen St W' });
  });

  it('rejects slots that already started today, past dates and far-future dates', () => {
    const s = showingInputSchema(now);
    expect(s.safeParse({ ...valid, date: '2026-12-03', slotStart: 12 }).success).toBe(false);
    expect(s.safeParse({ ...valid, date: '2026-12-03', slotStart: 14 }).success).toBe(true);
    expect(s.safeParse({ ...valid, date: '2026-12-01' }).success).toBe(false);
    expect(s.safeParse({ ...valid, date: '2027-03-01' }).success).toBe(false);
  });

  it('rejects unknown cities, invalid slots, impossible dates and missing fields', () => {
    const s = showingInputSchema(now);
    expect(s.safeParse({ ...valid, city: 'ottawa' }).success).toBe(false);
    expect(s.safeParse({ ...valid, slotStart: 11 }).success).toBe(false);
    expect(s.safeParse({ ...valid, date: '2026-02-30' }).success).toBe(false);
    expect(s.safeParse({ ...valid, address: '  ' }).success).toBe(false);
    expect(s.safeParse({ ...valid, agentName: undefined }).success).toBe(false);
  });
});
