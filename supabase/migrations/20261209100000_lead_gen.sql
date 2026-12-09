-- Lead Gen: find businesses by the software their website uses (a booking
-- widget, an events platform, a scheduling link). Three tables:
--   lead_gen_fingerprints  the software to look for and the traces it leaves
--   lead_gen_searches      saved searches (terms, places, software)
--   lead_gen_results       businesses found, with what was detected and where
-- Staff only for now (Redial's own lists, workspace_id null). workspace_id
-- is there so customers can get their own lists later.

create table if not exists public.lead_gen_fingerprints (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 1 and 80),
  category text not null default 'booking' check (category in ('booking', 'events', 'appointments', 'restaurant', 'crm', 'payments', 'other')),
  -- Lower-case text to find in the page's HTML: script and iframe sources,
  -- links, widget class names.
  patterns text[] not null default '{}' check (cardinality(patterns) between 1 and 30),
  active boolean not null default true,
  built_in boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lead_gen_searches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  terms text[] not null default '{}',          -- "wedding venue", "event space"
  categories text[] not null default '{}',     -- "Event venue", "Banquet hall"
  business_names text[] not null default '{}', -- specific businesses
  urls text[] not null default '{}',           -- websites to check directly
  city text, state text, zip text,
  radius_miles smallint check (radius_miles between 1 and 100),
  software text[] not null default '{}',       -- fingerprint slugs; empty = any
  pages smallint not null default 1 check (pages between 1 and 3),
  min_rating numeric(2, 1) check (min_rating between 0 and 5),
  min_reviews integer check (min_reviews >= 0),
  require_website boolean not null default true,
  notes text check (char_length(notes) <= 2000),
  status text not null default 'draft' check (status in ('draft', 'searching', 'checking', 'done', 'error')),
  last_error text,
  last_run_at timestamptz,
  found integer not null default 0 check (found >= 0),
  matched integer not null default 0 check (matched >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (workspace_id is null)
);
create index if not exists lead_gen_searches_workspace_idx on public.lead_gen_searches (workspace_id, updated_at desc);
create index if not exists lead_gen_searches_created_by_idx on public.lead_gen_searches (created_by);

create table if not exists public.lead_gen_results (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  search_id uuid references public.lead_gen_searches (id) on delete set null,
  place_id text check (char_length(place_id) <= 300),
  name text not null check (char_length(name) between 1 and 200),
  website text check (char_length(website) <= 500),
  phone text, phone_e164 text, email text,
  address text, city text, state text, zip text,
  category text,
  rating numeric(2, 1) check (rating between 0 and 5),
  reviews integer check (reviews >= 0),
  latitude double precision, longitude double precision,
  software text[] not null default '{}',                 -- fingerprint slugs found
  evidence jsonb not null default '[]'::jsonb,           -- [{slug, page, match}]
  site_status text not null default 'pending' check (site_status in ('pending', 'checked', 'no_site', 'unreachable', 'blocked')),
  checked_at timestamptz,
  status text not null default 'new' check (status in ('new', 'reviewed', 'contacted', 'lead', 'in_pipeline', 'archived')),
  contact_id uuid references public.crm_contacts (id) on delete set null,
  notes text check (char_length(notes) <= 5000),
  follow_up_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (workspace_id is null)
);
-- One row per business per list: by Google place, else by website.
create unique index if not exists lead_gen_results_place_key on public.lead_gen_results
  (coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid), place_id) where place_id is not null;
create unique index if not exists lead_gen_results_site_key on public.lead_gen_results
  (coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid), website) where place_id is null and website is not null;
create index if not exists lead_gen_results_search_idx on public.lead_gen_results (search_id);
create index if not exists lead_gen_results_status_idx on public.lead_gen_results (workspace_id, status, created_at desc);
create index if not exists lead_gen_results_pending_idx on public.lead_gen_results (search_id) where site_status = 'pending';
create index if not exists lead_gen_results_contact_idx on public.lead_gen_results (contact_id);

-- Grants: only what the app writes.
revoke all on public.lead_gen_fingerprints, public.lead_gen_searches, public.lead_gen_results from anon, authenticated;
grant select, insert, delete on public.lead_gen_fingerprints to authenticated;
grant update (name, category, patterns, active, updated_at) on public.lead_gen_fingerprints to authenticated;
grant select, insert, delete on public.lead_gen_searches to authenticated;
grant update (name, terms, categories, business_names, urls, city, state, zip, radius_miles, software, pages, min_rating, min_reviews,
  require_website, notes, status, last_error, last_run_at, found, matched, updated_at) on public.lead_gen_searches to authenticated;
grant select, insert, delete on public.lead_gen_results to authenticated;
grant update (search_id, name, website, phone, phone_e164, email, address, city, state, zip, category, rating, reviews, latitude, longitude,
  software, evidence, site_status, checked_at, status, contact_id, notes, follow_up_at, updated_at) on public.lead_gen_results to authenticated;

alter table public.lead_gen_fingerprints enable row level security;
alter table public.lead_gen_searches enable row level security;
alter table public.lead_gen_results enable row level security;

-- The software library: staff read it; crm.manage edits it.
create policy "lead_gen_fingerprints_select" on public.lead_gen_fingerprints for select to authenticated
  using ((select private.staff_can('crm.view')));
create policy "lead_gen_fingerprints_insert" on public.lead_gen_fingerprints for insert to authenticated
  with check ((select private.staff_can('crm.manage')));
create policy "lead_gen_fingerprints_update" on public.lead_gen_fingerprints for update to authenticated
  using ((select private.staff_can('crm.manage'))) with check ((select private.staff_can('crm.manage')));
create policy "lead_gen_fingerprints_delete" on public.lead_gen_fingerprints for delete to authenticated
  using (not built_in and (select private.staff_can('crm.manage')));

-- Searches and results: Redial's own (workspace_id null), staff only.
create policy "lead_gen_searches_select" on public.lead_gen_searches for select to authenticated
  using (workspace_id is null and (select private.staff_can('crm.view')));
create policy "lead_gen_searches_insert" on public.lead_gen_searches for insert to authenticated
  with check (workspace_id is null and (select private.staff_can('crm.manage')));
create policy "lead_gen_searches_update" on public.lead_gen_searches for update to authenticated
  using (workspace_id is null and (select private.staff_can('crm.manage')))
  with check (workspace_id is null and (select private.staff_can('crm.manage')));
create policy "lead_gen_searches_delete" on public.lead_gen_searches for delete to authenticated
  using (workspace_id is null and (select private.staff_can('crm.manage')));

create policy "lead_gen_results_select" on public.lead_gen_results for select to authenticated
  using (workspace_id is null and (select private.staff_can('crm.view')));
create policy "lead_gen_results_insert" on public.lead_gen_results for insert to authenticated
  with check (workspace_id is null and (select private.staff_can('crm.manage')));
create policy "lead_gen_results_update" on public.lead_gen_results for update to authenticated
  using (workspace_id is null and (select private.staff_can('crm.manage')))
  with check (workspace_id is null and (select private.staff_can('crm.manage')));
create policy "lead_gen_results_delete" on public.lead_gen_results for delete to authenticated
  using (workspace_id is null and (select private.staff_can('crm.manage')));

-- Starter library: the booking, event and appointment tools venues and
-- service businesses use, with the domains and widget names they embed.
insert into public.lead_gen_fingerprints (slug, name, category, patterns, built_in) values
  ('tripleseat', 'Tripleseat', 'events', array['tripleseat.com', 'tripleseat'], true),
  ('calendly', 'Calendly', 'appointments', array['calendly.com', 'assets.calendly.com'], true),
  ('square-appointments', 'Square Appointments', 'appointments', array['squareup.com/appointments', 'square.site', 'app.squareup.com/appointments'], true),
  ('square', 'Square (online store or payments)', 'payments', array['squareup.com', 'square.site', 'squarecdn.com'], true),
  ('fresha', 'Fresha', 'appointments', array['fresha.com'], true),
  ('mangomint', 'Mangomint', 'appointments', array['mangomint.com'], true),
  ('simplybook', 'SimplyBook.me', 'appointments', array['simplybook.me', 'simplybook.it'], true),
  ('hubspot', 'HubSpot', 'crm', array['js.hs-scripts.com', 'hubspot.com', 'hs-analytics.net', 'hsforms.net'], true),
  ('cvent', 'Cvent', 'events', array['cvent.com'], true),
  ('bizzabo', 'Bizzabo', 'events', array['bizzabo.com'], true),
  ('splash', 'Splash', 'events', array['splashthat.com'], true),
  ('vfairs', 'vFairs', 'events', array['vfairs.com'], true),
  ('sova', 'Sova', 'events', array['sova.app', 'sovaapp.com'], true),
  ('perfect-venue', 'Perfect Venue', 'events', array['perfectvenue.com'], true),
  ('honeybook', 'HoneyBook', 'events', array['honeybook.com', 'hbcdn.honeybook'], true),
  ('eventbrite', 'Eventbrite', 'events', array['eventbrite.com'], true),
  ('opentable', 'OpenTable', 'restaurant', array['opentable.com'], true),
  ('resy', 'Resy', 'restaurant', array['resy.com', 'widgets.resy.com'], true),
  ('sevenrooms', 'SevenRooms', 'restaurant', array['sevenrooms.com'], true),
  ('toast', 'Toast', 'restaurant', array['toasttab.com'], true),
  ('acuity', 'Acuity Scheduling', 'appointments', array['acuityscheduling.com', 'as.me/'], true),
  ('vagaro', 'Vagaro', 'appointments', array['vagaro.com'], true),
  ('booksy', 'Booksy', 'appointments', array['booksy.com'], true),
  ('mindbody', 'Mindbody', 'appointments', array['mindbodyonline.com', 'healcode.com', 'brandedweb.mindbodyonline'], true),
  ('boulevard', 'Boulevard', 'appointments', array['joinblvd.com', 'blvd.co'], true),
  ('glossgenius', 'GlossGenius', 'appointments', array['glossgenius.com'], true),
  ('peek', 'Peek', 'booking', array['peek.com', 'book.peek.com'], true),
  ('fareharbor', 'FareHarbor', 'booking', array['fareharbor.com'], true),
  ('checkfront', 'Checkfront', 'booking', array['checkfront.com'], true),
  ('housecall-pro', 'Housecall Pro', 'booking', array['housecallpro.com'], true),
  ('jobber', 'Jobber', 'booking', array['getjobber.com', 'clienthub.getjobber'], true),
  ('servicetitan', 'ServiceTitan', 'booking', array['servicetitan.com', 'scheduler.servicetitan'], true)
on conflict (slug) do nothing;

notify pgrst, 'reload schema';
