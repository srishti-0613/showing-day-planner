import { findCity } from '@/lib/cities';
import { buildWeekPlan } from '@/lib/recommend';
import { getCityForecast } from '@/lib/server/forecast-service';
import { jsonError } from '@/lib/server/http';
import { torontoNow } from '@/lib/time';

/** GET /api/forecast?city=brampton : the week plan (forecast + ranked recommendations). */
export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get('city');
  const city = findCity(slug);
  if (!city) return jsonError(400, 'unknown_city', 'Please choose one of the listed cities.');

  try {
    const { forecast, fetchedAt, source } = await getCityForecast(city);
    const now = torontoNow();
    const plan = buildWeekPlan(forecast, now);

    return Response.json(
      { city: { slug: city.slug, name: city.name }, today: now.date, fetchedAt, source, ...plan },
      {
        headers: {
          // Let Vercel's CDN reuse the response for 5 minutes. Stale fallbacks are never cached,
          // so a recovered Open-Meteo is picked up on the next request.
          'Cache-Control': source === 'stale' ? 'no-store' : 'public, s-maxage=300',
        },
      },
    );
  } catch (err) {
    console.error('Forecast unavailable:', err);
    return jsonError(
      503,
      'weather_unavailable',
      "We couldn't load the weather right now. Please try again in a few minutes.",
    );
  }
}
