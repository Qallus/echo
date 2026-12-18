-- Google Analytics 4 -> Admin -> Analytics -> Google Analytics.
-- A daily job (and "Sync now") copies GA4's numbers through the Google
-- Analytics Data API, signed in as Redial's Google service account.
--   ga4_daily  one row per day: users, sessions, engagement, views, key events
--   ga4_rows   the same days broken down by page, source, country, city,
--              device and event
-- Staff with analytics.view read them; settings.manage (the sync) writes.

create table public.ga4_daily (
  day date primary key,
  active_users integer not null default 0,
  new_users integer not null default 0,
  sessions integer not null default 0,
  engaged_sessions integer not null default 0,
  page_views integer not null default 0,
  session_seconds numeric(12, 2) not null default 0,  -- average session length that day
  key_events integer not null default 0,
  synced_at timestamptz not null default now()
);

create table public.ga4_rows (
  day date not null,
  dimension text not null check (dimension in ('page', 'source', 'country', 'city', 'device', 'event')),
  value text not null check (char_length(value) <= 500),
  users integer not null default 0,
  sessions integer not null default 0,
  count integer not null default 0,  -- page: views; source: key events; event: times fired; others: engaged sessions
  primary key (day, dimension, value)
);
create index ga4_rows_dimension_day_idx on public.ga4_rows (dimension, day);

revoke all on public.ga4_daily, public.ga4_rows from anon, authenticated;
grant select, insert, update, delete on public.ga4_daily, public.ga4_rows to authenticated;

alter table public.ga4_daily enable row level security;
alter table public.ga4_rows enable row level security;

create policy "ga4_daily_select" on public.ga4_daily for select to authenticated using ((select private.staff_can('analytics.view')));
create policy "ga4_daily_write" on public.ga4_daily for all to authenticated
  using ((select private.staff_can('settings.manage'))) with check ((select private.staff_can('settings.manage')));
create policy "ga4_rows_select" on public.ga4_rows for select to authenticated using ((select private.staff_can('analytics.view')));
create policy "ga4_rows_write" on public.ga4_rows for all to authenticated
  using ((select private.staff_can('settings.manage'))) with check ((select private.staff_can('settings.manage')));
