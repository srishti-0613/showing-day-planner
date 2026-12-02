import { describe, expect, it } from 'vitest';
import { buildWeekPlan, evaluateSlot, ratingFor, scoreSlot } from '@/lib/recommend';
import { day, forecast, slotHours } from './fixtures';

const D = '2026-12-03';
const score = (overrides: Parameters<typeof slotHours>[3], start = 12, dayOverrides = {}) =>
  scoreSlot(D, start, start + 2, slotHours(D, start, start + 2, overrides), day(D, dayOverrides));

describe('scoreSlot: what makes a slot good or bad', () => {
  it('rates a dry, mild, calm afternoon as Great with a plain-English reason', () => {
    const s = score({ temperature: 12, feelsLike: 12, windGusts: 12, cloudCover: 40 });
    expect(s.rating).toBe('great');
    expect(s.reason).toBe('Dry and 12°C, light wind');
    expect(s.label).toBe('12 PM – 2 PM');
  });

  it('says "Sunny" when it is dry and clear', () => {
    expect(score({ cloudCover: 5 }).reason).toMatch(/^Sunny and 18°C/);
  });

  it('heavily penalises likely rain and explains it', () => {
    const s = score({ precipProbability: 80, precipitation: 0.6, weatherCode: 61 });
    expect(s.rating).not.toBe('great');
    expect(s.score).toBeLessThanOrEqual(55);
    expect(s.reason).toMatch(/^Rain likely \(80%\)/);
  });

  it('uses the worst hour in the slot, not the average', () => {
    const hours = slotHours(D, 12, 14);
    hours[1] = { ...hours[1], precipProbability: 90 };
    expect(scoreSlot(D, 12, 14, hours, day(D)).precipProbability).toBe(90);
  });

  it('treats a small chance of rain as a minor issue', () => {
    const s = score({ precipProbability: 25 });
    expect(s.rating).toBe('great');
    expect(s.reason).toMatch(/Small chance of rain \(25%\)/);
  });

  it('penalises snow more than rain at the same probability', () => {
    const rain = score({ precipProbability: 50, weatherCode: 61 });
    const snow = score({ precipProbability: 50, weatherCode: 73, snowfall: 0.3 });
    expect(snow.score).toBeLessThan(rain.score);
    expect(snow.reason).toMatch(/snow/);
  });

  it('rates thunderstorms and freezing rain as Poor', () => {
    expect(score({ weatherCode: 95, precipProbability: 60 }).rating).toBe('poor');
    const ice = score({ weatherCode: 66, precipProbability: 60, temperature: -1, feelsLike: -5 });
    expect(ice.rating).toBe('poor');
    expect(ice.reason).toMatch(/Freezing rain/);
  });

  it('mentions feels-like temperature when wind chill makes a real difference', () => {
    const s = score({ temperature: -2, feelsLike: -9 });
    expect(s.reason).toMatch(/-2°C \(feels -9°C\)/);
    expect(s.score).toBeLessThan(score({ temperature: 15, feelsLike: 15 }).score);
  });

  it('does not over-penalise ordinary cold: a dry 2°C day is still Good', () => {
    expect(ratingFor(score({ temperature: 2, feelsLike: 2 }).score)).toMatch(/great|good/);
  });

  it('penalises extreme cold and heat', () => {
    expect(score({ temperature: -14, feelsLike: -22 }).score).toBeLessThanOrEqual(65);
    expect(score({ temperature: 34, feelsLike: 38 }).score).toBeLessThanOrEqual(70);
  });

  it('penalises strong wind gusts', () => {
    const s = score({ windGusts: 72 });
    expect(s.reason).toMatch(/very windy \(gusts 72 km\/h\)/);
    expect(s.score).toBeLessThanOrEqual(70);
  });

  it('penalises a slot that runs past sunset (December 4–6 PM)', () => {
    const s = score({}, 16, { sunset: `${D}T16:41` });
    expect(s.reason).toMatch(/dark from 4:41 PM/);
    expect(s.afterDark).toBe(true);
    const midday = score({}, 12, { sunset: `${D}T16:41` });
    expect(s.score).toBeLessThan(midday.score);
  });

  it('stacks problems: cold, rainy and windy is Poor', () => {
    const s = score({ temperature: 3, feelsLike: -2, precipProbability: 90, precipitation: 3, windGusts: 55, weatherCode: 63 });
    expect(s.rating).toBe('poor');
    expect(s.score).toBeGreaterThanOrEqual(0);
  });

  it('maps scores to ratings at the documented thresholds', () => {
    expect([100, 80, 79, 60, 59, 40, 39, 0].map(ratingFor)).toEqual([
      'great', 'great', 'good', 'good', 'fair', 'fair', 'poor', 'poor',
    ]);
  });
});

describe('buildWeekPlan', () => {
  it('returns 7 days with 4 slots each, in date order, when viewed early in the morning', () => {
    const plan = buildWeekPlan(forecast(D, 8), { date: D, hour: 7 });
    expect(plan.days).toHaveLength(7);
    expect(plan.days[0].label).toBe('Today');
    expect(plan.days[1].label).toBe('Tomorrow');
    expect(plan.days.every((d) => d.slots.length === 4)).toBe(true);
    expect(plan.days.map((d) => d.slots.map((s) => s.start))[0]).toEqual([10, 12, 14, 16]);
  });

  it("hides today's slots that have already started (Toronto time)", () => {
    const plan = buildWeekPlan(forecast(D, 8), { date: D, hour: 12.5 });
    expect(plan.days[0].slots.map((s) => s.start)).toEqual([14, 16]);
  });

  it('skips today entirely in the evening and still shows 7 days', () => {
    const plan = buildWeekPlan(forecast(D, 8), { date: D, hour: 19 });
    expect(plan.days).toHaveLength(7);
    expect(plan.days[0].date).toBe('2026-12-04');
    expect(plan.days[0].label).toBe('Tomorrow');
  });

  it('ranks a dry day above a rainy one and picks the best slots of the week', () => {
    const rainyDay = '2026-12-04';
    const plan = buildWeekPlan(
      forecast(D, 8, (date, h) =>
        date === rainyDay ? { precipProbability: 90, precipitation: 2.5, weatherCode: 63 } : h === 14 ? { cloudCover: 5 } : {},
      ),
      { date: D, hour: 7 },
    );
    const rainy = plan.days.find((d) => d.date === rainyDay)!;
    expect(rainy.rank).toBe(7);
    expect(rainy.rating).toBe('poor');
    expect(plan.topSlots).toHaveLength(3);
    expect(plan.topSlots.every((s) => s.date !== rainyDay)).toBe(true);
    // Ranks are a permutation of 1..7
    expect(plan.days.map((d) => d.rank).sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('summarises a day using showing hours only, so overnight rain does not make a dry afternoon look wet', () => {
    const plan = buildWeekPlan(
      forecast(D, 8, (date, h) => (date === D && h < 6 ? { precipProbability: 95, weatherCode: 63 } : {})),
      { date: D, hour: 7 },
    );
    expect(plan.days[0].daytime.precipProbabilityMax).toBe(0);
    expect(plan.days[0].rating).toBe('great');
  });

  it('breaks ties in favour of the sooner slot', () => {
    const plan = buildWeekPlan(forecast(D, 8), { date: D, hour: 7 });
    expect(plan.topSlots[0]).toMatchObject({ date: D, start: 10 });
  });

  it('skips slots with missing hourly data instead of guessing', () => {
    const f = forecast(D, 8);
    f.hours = f.hours.filter((h) => h.time !== `${D}T11:00`);
    const plan = buildWeekPlan(f, { date: D, hour: 7 });
    expect(plan.days[0].slots.map((s) => s.start)).toEqual([12, 14, 16]);
  });

  it('returns no days (empty state) for an empty forecast', () => {
    const f = forecast(D, 1);
    f.hours = [];
    expect(buildWeekPlan(f, { date: D, hour: 7 }).days).toEqual([]);
  });
});

describe('evaluateSlot', () => {
  it('scores a specific saved slot', () => {
    expect(evaluateSlot(forecast(D, 8), '2026-12-05', 14)).toMatchObject({ date: '2026-12-05', start: 14 });
  });

  it('returns null outside the forecast range or for an invalid slot', () => {
    expect(evaluateSlot(forecast(D, 8), '2026-12-25', 14)).toBeNull();
    expect(evaluateSlot(forecast(D, 8), D, 11)).toBeNull();
  });
});
