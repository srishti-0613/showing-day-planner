# Showing Day Planner

Pick a GTA city, see the week ahead, and get a ranked, plain-English recommendation of the best days and times to hold a showing or open house. Agents can save a planned showing, and the app warns the team if its forecast turns bad.

- **Live:** `https://<your-deployment>.vercel.app` (replace after deploying)
- **Stack:** Next.js 16 (TypeScript, App Router) on Vercel, Supabase Postgres, Open-Meteo, Tailwind CSS, Vitest.

## Run it locally

```bash
npm install
cp .env.example .env.local     # add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
npm run dev                    # http://localhost:3000
```

Database: in a free Supabase project, open **SQL Editor** and run [`supabase/migrations/20261202000000_showings_and_weather_cache.sql`](supabase/migrations/20261202000000_showings_and_weather_cache.sql). The forecast still works without Supabase (it just isn't cached), but saved showings need it.

## Tests

```bash
npm test
```

47 tests covering:

- **The recommendation rules:** each weather factor, the rating thresholds, ranking and tie-breaks, hiding slots that have already passed, skipping today late in the evening, gaps in the data, and summaries that use daytime hours only.
- **Toronto time:** EST and EDT, UTC dates that roll over in Toronto, and Open-Meteo's local timestamps.
- **The cache:** a cold cache, a fresh hit, expiry, the stale fallback when Open-Meteo is down, a copy too old to trust, and Supabase being down.
- **Open-Meteo parsing:** null values, bad response shapes, HTTP errors and network failures.
- **Saved-showing alerts and form validation.**

## What makes a slot good or bad

Showings run in four 2-hour daytime slots: 10–12, 12–2, 2–4 and 4–6. Each slot starts at **100 points** and loses points for things that actually hurt a showing:

| Factor | Penalty | Why |
|---|---|---|
| Rain or snow likely (≥70%, or ≥2 mm) | −65 | Far fewer visitors, wet floors, buyers rush past the yard |
| Moderate chance (40–69%, or ≥0.5 mm) | −42 | Real risk; worth avoiding if a dry slot exists |
| Small chance (20–39%) | −10 | Usually fine |
| Snow (on top of the above) | −10 | Slush tracked inside, slippery driveways |
| Thunderstorm or freezing rain | −70 | People won't come; icy steps are a safety issue |
| Feels like below −15 / −5 / 5 °C | −35 / −20 / −10 | Deep cold keeps people home, while a dry 2 °C day is still fine in Canada |
| Feels like above 26 / 30 / 35 °C | −5 / −15 / −30 | Heat is unpleasant for walking the lot and inside non-air-conditioned homes |
| Gusts ≥35 / ≥50 / ≥70 km/h | −5 / −15 / −30 | Doors slam, signs blow over, waiting at the door is miserable |
| Part of the slot after sunset | up to −30 | Buyers can't judge curb appeal, the yard or the street. In December the sun sets at ~4:40 PM |
| Fog / heavy overcast | −10 / −5 | The home simply shows less well |

The worst hour in the slot counts for rain and wind (a downpour at 1 PM ruins the 12–2 slot), and the average counts for temperature. **Ratings:** Great ≥80, Good ≥60, Fair ≥40, Poor <40. The reason text is built from the same factors ("Dry and 12°C, light wind", or "Rain likely (81%) and 7°C (feels 2°C), windy (gusts 50 km/h)"). **Days** are ranked on 60% best slot + 40% average slot, because one great slot is enough for an open house but a day that's good all day is more flexible. Ties go to the sooner date.

## Times

All times are Toronto time, whatever timezone the server or phone is in. Open-Meteo is called with `timezone=America/Toronto`, so it returns local wall-clock times like `2026-12-03T14:00`. These are kept as strings and never passed to `new Date()`, which would read them in the server's timezone (UTC on Vercel) and shift every slot by 4–5 hours. "Now" is computed with `Intl` in `America/Toronto`, so slots that have already started today are hidden, and late in the evening the week starts tomorrow (8 days are fetched so there are always 7 to show). Sunset comes from Open-Meteo for each city and day.

## Caching: how often Open-Meteo is called

Cache-aside in Supabase (`weather_cache`, one row per city):

1. A cached forecast less than **1 hour** old is used directly, with no Open-Meteo call.
2. Otherwise the app calls Open-Meteo (8 s timeout), saves the result, and uses it.
3. If Open-Meteo fails, it serves the last good forecast if it's under **12 hours** old, with a clear "showing an earlier forecast from 3 hours ago" banner.
4. If there's nothing usable, the page shows a friendly error with a **Try again** button.

Forecast models only update every few hours, and agents plan days ahead, so a 1-hour-old forecast is just as good. That caps Open-Meteo at **about 24 calls per city per day, no matter how many agents use the app**. On top of that, Vercel's CDN reuses each city's response for 5 minutes, and simultaneous requests on one server share a single lookup. A Supabase outage never blocks the forecast: failed cache reads and writes are logged and skipped.

## Loading, empty and error states

- **While loading:** skeleton cards with "Checking the forecast…".
- **Weather API slow or down:** the stale-forecast banner, or an error card with *Try again*. The rest of the app, including saved showings, keeps working, and nothing goes blank.
- **Other problems:** timeouts, being offline, and server errors each get their own plain-English message.
- **Empty states:** clear messages for no forecast days and for no saved showings yet.

To demo failure, block `/api/forecast` in the browser's DevTools (Network → Block request URL). The browser never calls Open-Meteo directly; the server does. Alternatively, set `SIMULATE_WEATHER_OUTAGE=true` to make the server's Open-Meteo calls fail, which shows the stale fallback.

## Saved showings

An agent saves the address, agent name, city, date and slot, from up to 30 days ahead. **At booking time, the server stores a snapshot** of that slot's score, rating and reason, computed from its own forecast so the client can't fake it. The Saved showings tab re-scores every upcoming showing against the current forecast and flags it:

- **Forecast turned bad:** it was OK when booked and is now Poor. Shown in red.
- **Forecast worse than when booked:** the score dropped by 20+ points. Shown in amber.
- **Poor weather expected:** it was already Poor when booked. Shown in red.
- **Forecast not available yet:** the date is beyond the 7-day forecast. It gets checked automatically later.

A summary at the top ("1 showing needs attention") makes problems hard to miss. The same property can't be double-booked for the same slot (unique index), and showings can be cancelled.

## Security

The browser only talks to this app's own API routes, never to Supabase directly. The Supabase service-role key is read only in `src/lib/server/*`, which imports `server-only`, so the build fails if that code is ever bundled for the browser. Both tables have RLS enabled with no policies, so the public anon key can't read or write anything. There are no secrets in the repo; see `.env.example`.

## Assumptions, and what I'd do next

- **No login, as the brief says.** That means anyone with the link can save or cancel showings. Next I'd add simple team sign-in (Supabase Auth) and per-agent ownership.
- City coordinates are hard-coded (the 6 required cities plus Markham, Richmond Hill, Burlington and Caledon), which is more reliable than geocoding. Next: geocode the property address for a hyper-local forecast.
- **Next steps:** an editable/reschedulable showing, push or email alerts when a forecast turns bad (a scheduled job instead of on view), letting agents tune the weights (some don't mind cold), and Playwright end-to-end tests for the UI.

## How I used AI

I used Claude Code to scaffold the app, draft the scoring rules and tests, and build the UI, then reviewed and tested the result. Things it got wrong that I caught and changed:

- **Scoring too gentle on rain.** The first weights rated "90% rain, 4 mm, 55 km/h gusts" and thunderstorms as *Fair*. The tests I wrote from a realtor's point of view failed, so I made rain the dominant factor (−65 for likely rain, −70 for storms or ice).
- **A day labelled "Great" next to "92% rain".** The day summary used Open-Meteo's 24-hour daily values, so overnight rain made a dry afternoon look wet. Now the summary uses only 10 AM–6 PM data, and there's a test for it.
- **Next.js 16 specifics.** It computed "today" during render, which the build rejected for the prerendered page under Cache Components. I moved it into the booking interaction. It also left an old-style `export const dynamic` pattern in the routes, which this version no longer supports.
