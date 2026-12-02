import { connection } from 'next/server';
import { findCity } from '@/lib/cities';
import { evaluateSlot, type SlotPlan } from '@/lib/recommend';
import { getCityForecast } from '@/lib/server/forecast-service';
import { jsonError } from '@/lib/server/http';
import { supabaseAdmin } from '@/lib/server/supabase';
import { checkShowing, showingInputSchema, type ShowingRow } from '@/lib/showings';
import { torontoNow } from '@/lib/time';
import type { Forecast } from '@/lib/weather/types';

const COLUMNS =
  'id, address, agent_name, city_slug, showing_date, slot_start, booked_score, booked_rating, booked_reason, created_at';

/** Forecasts for several cities at once; a city whose weather fails maps to null. */
async function forecastsFor(slugs: string[]): Promise<Map<string, Forecast | null>> {
  const entries = await Promise.all(
    [...new Set(slugs)].map(async (slug) => {
      const city = findCity(slug);
      if (!city) return [slug, null] as const;
      try {
        return [slug, (await getCityForecast(city)).forecast] as const;
      } catch {
        return [slug, null] as const;
      }
    }),
  );
  return new Map(entries);
}

/** GET /api/showings : upcoming showings, each re-checked against the current forecast. */
export async function GET() {
  await connection(); // always run at request time: "upcoming" depends on the current time
  const now = torontoNow();

  let rows: ShowingRow[];
  try {
    const { data, error } = await supabaseAdmin()
      .from('showings')
      .select(COLUMNS)
      .gte('showing_date', now.date)
      .order('showing_date')
      .order('slot_start')
      .limit(200);
    if (error) throw error;
    rows = data as ShowingRow[];
  } catch (err) {
    console.error('Loading showings failed:', err);
    return jsonError(503, 'storage_unavailable', "We couldn't load saved showings right now. Please try again.");
  }

  // Drop today's showings whose 2-hour slot has already finished.
  rows = rows.filter((r) => !(r.showing_date === now.date && now.hour >= r.slot_start + 2));
  const forecasts = await forecastsFor(rows.map((r) => r.city_slug));

  const showings = rows.map((row) => {
    const forecast = forecasts.get(row.city_slug);
    const current = forecast ? evaluateSlot(forecast, row.showing_date, row.slot_start) : null;
    const check = checkShowing({ score: row.booked_score, rating: row.booked_rating }, current);
    if (!forecast) check.headline = 'Weather temporarily unavailable';
    return { ...row, city_name: findCity(row.city_slug)?.name ?? row.city_slug, check };
  });

  return Response.json({ today: now.date, showings }, { headers: { 'Cache-Control': 'no-store' } });
}

/** POST /api/showings : save a planned showing, with a snapshot of the forecast at booking time. */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, 'invalid_json', 'Something went wrong sending the form. Please try again.');
  }

  const now = torontoNow();
  const parsed = showingInputSchema(now).safeParse(body);
  if (!parsed.success) {
    const fields = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? 'form'), i.message]));
    return jsonError(400, 'validation_error', 'Please check the highlighted fields.', fields);
  }
  const input = parsed.data;

  // The snapshot is computed on the server from our own forecast; the client can't fake it.
  // If the weather is unavailable, the showing is still saved (without a snapshot).
  let snapshot: SlotPlan | null = null;
  try {
    const { forecast } = await getCityForecast(findCity(input.city)!);
    snapshot = evaluateSlot(forecast, input.date, input.slotStart);
  } catch (err) {
    console.error('Could not snapshot forecast for new showing:', err);
  }

  try {
    const { data, error } = await supabaseAdmin()
      .from('showings')
      .insert({
        address: input.address,
        agent_name: input.agentName,
        city_slug: input.city,
        showing_date: input.date,
        slot_start: input.slotStart,
        booked_score: snapshot?.score ?? null,
        booked_rating: snapshot?.rating ?? null,
        booked_reason: snapshot?.reason.slice(0, 300) ?? null,
      })
      .select(COLUMNS)
      .single();

    if (error?.code === '23505') {
      return jsonError(409, 'already_booked', 'This property already has a showing booked for that time.');
    }
    if (error) throw error;
    return Response.json({ showing: data }, { status: 201 });
  } catch (err) {
    console.error('Saving showing failed:', err);
    return jsonError(503, 'storage_unavailable', "We couldn't save the showing right now. Please try again.");
  }
}
