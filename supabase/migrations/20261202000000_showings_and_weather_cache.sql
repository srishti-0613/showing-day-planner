-- Showing Day Planner schema
-- Run once in the Supabase SQL editor (or with `supabase db push`).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- weather_cache: latest Open-Meteo forecast per city
-- ---------------------------------------------------------------------------
-- One row per city, overwritten on refresh. The app reads this first and only calls
-- Open-Meteo when the row is missing or older than 1 hour (see src/lib/weather/cache.ts).
create table if not exists public.weather_cache (
  city_slug   text primary key check (city_slug ~ '^[a-z-]{2,40}$'),
  forecast    jsonb not null,
  fetched_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- showings: planned showings / open houses
-- ---------------------------------------------------------------------------
create table if not exists public.showings (
  id             uuid primary key default gen_random_uuid(),
  address        text not null check (char_length(address) between 5 and 200),
  agent_name     text not null check (char_length(agent_name) between 2 and 80),
  city_slug      text not null check (city_slug ~ '^[a-z-]{2,40}$'),
  showing_date   date not null,
  -- Local Toronto hour the 2-hour slot starts at: 10, 12, 14 or 16.
  slot_start     smallint not null check (slot_start in (10, 12, 14, 16)),
  -- Snapshot of the forecast when it was booked, so we can tell if it has turned bad since.
  booked_score   smallint check (booked_score between 0 and 100),
  booked_rating  text check (booked_rating in ('great', 'good', 'fair', 'poor')),
  booked_reason  text check (char_length(booked_reason) <= 300),
  created_at     timestamptz not null default now()
);

-- The same property can't be booked twice for the same slot (case/spacing-insensitive address).
create unique index if not exists showings_unique_property_slot
  on public.showings (lower(regexp_replace(address, '\s+', ' ', 'g')), showing_date, slot_start);

-- Upcoming showings are listed by date.
create index if not exists showings_date_idx on public.showings (showing_date, slot_start);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
-- The browser never talks to Supabase directly: all reads and writes go through the
-- Next.js API routes, which use the server-only service-role key (bypasses RLS).
-- RLS on with NO policies means the public anon key can't read or write anything.
alter table public.weather_cache enable row level security;
alter table public.showings      enable row level security;

revoke all on public.weather_cache from anon, authenticated;
revoke all on public.showings      from anon, authenticated;

-- The app's server-only key (service_role) needs full access. Granted explicitly so this
-- works even on projects created with "automatically expose new tables" turned off.
grant usage on schema public to service_role;
grant all on public.weather_cache to service_role;
grant all on public.showings      to service_role;
