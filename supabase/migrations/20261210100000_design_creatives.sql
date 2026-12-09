-- Design: AI ads and marketing creative (Marketing -> Design). Called
-- "creatives" in the database so it doesn't clash with summary_designs.
--   creative_brand_kits  a business's look: logo, colors, fonts, voice, tokens
--   creatives            one design (an ad, story set, email header, sign...)
--   creative_versions    each saved layout + art of a design
--   creative_assets      files: generated art, uploads, renders, mockups
-- Staff only while it's built (Redial's own, workspace_id null). workspace_id
-- is there so paying workspaces get their own later (premium bolt-on).
-- Files live in the private 'creatives' bucket at redial/<creative id>/...

create table if not exists public.creative_brand_kits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  contact_id uuid references public.crm_contacts (id) on delete set null,
  website text check (char_length(website) <= 500),
  logo_path text check (char_length(logo_path) <= 400),
  colors jsonb not null default '{}'::jsonb,      -- {primary, secondary, accent, neutral, ...}
  fonts jsonb not null default '{}'::jsonb,       -- {heading, body}
  tokens jsonb not null default '{}'::jsonb,      -- design tokens (normalized DTCG shape)
  components jsonb not null default '{}'::jsonb,  -- button, badge, pill, card styles
  imagery jsonb not null default '{}'::jsonb,     -- photo style, mood, use / avoid
  voice text check (char_length(voice) <= 4000),  -- tone, taglines, words to avoid
  notes text check (char_length(notes) <= 4000),
  is_default boolean not null default false,
  version integer not null default 1 check (version >= 1),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (workspace_id is null)
);
create index if not exists creative_brand_kits_workspace_idx on public.creative_brand_kits (workspace_id, updated_at desc);
create index if not exists creative_brand_kits_contact_idx on public.creative_brand_kits (contact_id);
create index if not exists creative_brand_kits_created_by_idx on public.creative_brand_kits (created_by);

create table if not exists public.creatives (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  title text not null check (char_length(title) between 1 and 160),
  type text not null default 'ad' check (type in ('ad', 'social', 'story', 'email', 'sms', 'hero', 'flyer', 'display', 'print')),
  status text not null default 'draft' check (status in ('draft', 'approved', 'scheduled', 'sent', 'archived')),
  goal text not null default 'own' check (goal in ('own', 'their_business', 'pitch_redial')),
  source text not null default 'prompt' check (source in ('prompt', 'recording', 'upload')),
  prompt text check (char_length(prompt) <= 8000),
  brief jsonb not null default '{}'::jsonb,       -- headline, offer, CTA, art directions
  sizes text[] not null default '{}',             -- size preset ids
  brand_kit_id uuid references public.creative_brand_kits (id) on delete set null,
  contact_id uuid references public.crm_contacts (id) on delete set null,
  recording_id uuid references public.recordings (id) on delete set null,
  current_version_id uuid,
  cover_path text check (char_length(cover_path) <= 400),
  tags text[] not null default '{}',
  scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (workspace_id is null)
);
create index if not exists creatives_workspace_idx on public.creatives (workspace_id, updated_at desc);
create index if not exists creatives_brand_kit_idx on public.creatives (brand_kit_id);
create index if not exists creatives_contact_idx on public.creatives (contact_id);
create index if not exists creatives_recording_idx on public.creatives (recording_id);
create index if not exists creatives_created_by_idx on public.creatives (created_by);

create table if not exists public.creative_versions (
  id uuid primary key default gen_random_uuid(),
  creative_id uuid not null references public.creatives (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  label text check (char_length(label) <= 120),
  layout jsonb not null default '{}'::jsonb,      -- layers per size
  art jsonb not null default '{}'::jsonb,         -- art paths, prompts, model
  created_at timestamptz not null default now()
);
create index if not exists creative_versions_creative_idx on public.creative_versions (creative_id, created_at desc);
create index if not exists creative_versions_created_by_idx on public.creative_versions (created_by);

alter table public.creatives add constraint creatives_current_version_fkey
  foreign key (current_version_id) references public.creative_versions (id) on delete set null;
create index if not exists creatives_current_version_idx on public.creatives (current_version_id);

create table if not exists public.creative_assets (
  id uuid primary key default gen_random_uuid(),
  creative_id uuid not null references public.creatives (id) on delete cascade,
  version_id uuid references public.creative_versions (id) on delete set null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  kind text not null check (kind in ('art', 'upload', 'render', 'mockup', 'print')),
  size text check (char_length(size) <= 60),
  path text not null unique check (char_length(path) <= 400),
  mime text not null check (char_length(mime) <= 80),
  width integer check (width > 0),
  height integer check (height > 0),
  bytes integer check (bytes >= 0),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists creative_assets_creative_idx on public.creative_assets (creative_id, created_at desc);
create index if not exists creative_assets_version_idx on public.creative_assets (version_id);
create index if not exists creative_assets_created_by_idx on public.creative_assets (created_by);

create trigger creative_brand_kits_updated_at before update on public.creative_brand_kits
  for each row execute function public.set_updated_at();
create trigger creatives_updated_at before update on public.creatives
  for each row execute function public.set_updated_at();

-- Grants: only what the app writes.
revoke all on public.creative_brand_kits, public.creatives, public.creative_versions, public.creative_assets from anon, authenticated;
grant select, insert, delete on public.creative_brand_kits, public.creatives, public.creative_versions, public.creative_assets to authenticated;
grant update (name, contact_id, website, logo_path, colors, fonts, tokens, components, imagery, voice, notes, is_default, version, archived_at)
  on public.creative_brand_kits to authenticated;
grant update (title, type, status, goal, source, prompt, brief, sizes, brand_kit_id, contact_id, recording_id, current_version_id,
  cover_path, tags, scheduled_at) on public.creatives to authenticated;
grant update (label) on public.creative_versions to authenticated;
grant update (meta) on public.creative_assets to authenticated;

alter table public.creative_brand_kits enable row level security;
alter table public.creatives enable row level security;
alter table public.creative_versions enable row level security;
alter table public.creative_assets enable row level security;

-- Redial's own (workspace_id null): staff with crm.view see, crm.manage change.
create policy "creative_brand_kits_select" on public.creative_brand_kits for select to authenticated
  using (workspace_id is null and (select private.staff_can('crm.view')));
create policy "creative_brand_kits_insert" on public.creative_brand_kits for insert to authenticated
  with check (workspace_id is null and (select private.staff_can('crm.manage')));
create policy "creative_brand_kits_update" on public.creative_brand_kits for update to authenticated
  using (workspace_id is null and (select private.staff_can('crm.manage')))
  with check (workspace_id is null and (select private.staff_can('crm.manage')));
create policy "creative_brand_kits_delete" on public.creative_brand_kits for delete to authenticated
  using (workspace_id is null and (select private.staff_can('crm.manage')));

create policy "creatives_select" on public.creatives for select to authenticated
  using (workspace_id is null and (select private.staff_can('crm.view')));
create policy "creatives_insert" on public.creatives for insert to authenticated
  with check (workspace_id is null and (select private.staff_can('crm.manage')));
create policy "creatives_update" on public.creatives for update to authenticated
  using (workspace_id is null and (select private.staff_can('crm.manage')))
  with check (workspace_id is null and (select private.staff_can('crm.manage')));
create policy "creatives_delete" on public.creatives for delete to authenticated
  using (workspace_id is null and (select private.staff_can('crm.manage')));

-- Versions and assets follow their design.
create policy "creative_versions_select" on public.creative_versions for select to authenticated
  using (exists (select 1 from public.creatives c where c.id = creative_id));
create policy "creative_versions_insert" on public.creative_versions for insert to authenticated
  with check ((select private.staff_can('crm.manage')) and exists (select 1 from public.creatives c where c.id = creative_id));
create policy "creative_versions_update" on public.creative_versions for update to authenticated
  using ((select private.staff_can('crm.manage')) and exists (select 1 from public.creatives c where c.id = creative_id))
  with check ((select private.staff_can('crm.manage')) and exists (select 1 from public.creatives c where c.id = creative_id));
create policy "creative_versions_delete" on public.creative_versions for delete to authenticated
  using ((select private.staff_can('crm.manage')) and exists (select 1 from public.creatives c where c.id = creative_id));

create policy "creative_assets_select" on public.creative_assets for select to authenticated
  using (exists (select 1 from public.creatives c where c.id = creative_id));
create policy "creative_assets_insert" on public.creative_assets for insert to authenticated
  with check ((select private.staff_can('crm.manage')) and exists (select 1 from public.creatives c where c.id = creative_id));
create policy "creative_assets_update" on public.creative_assets for update to authenticated
  using ((select private.staff_can('crm.manage')) and exists (select 1 from public.creatives c where c.id = creative_id))
  with check ((select private.staff_can('crm.manage')) and exists (select 1 from public.creatives c where c.id = creative_id));
create policy "creative_assets_delete" on public.creative_assets for delete to authenticated
  using ((select private.staff_can('crm.manage')) and exists (select 1 from public.creatives c where c.id = creative_id));

-- Files: private bucket. Redial's own live under redial/.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('creatives', 'creatives', false, 52428800,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml', 'application/pdf', 'font/woff', 'font/woff2', 'font/ttf', 'font/otf',
        'application/font-woff', 'application/x-font-ttf', 'application/octet-stream', 'video/mp4'])
on conflict (id) do nothing;

create policy "creatives_files_select" on storage.objects for select to authenticated
  using (bucket_id = 'creatives' and (storage.foldername(name))[1] = 'redial' and (select private.staff_can('crm.view')));
create policy "creatives_files_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'creatives' and (storage.foldername(name))[1] = 'redial' and (select private.staff_can('crm.manage')));
create policy "creatives_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'creatives' and (storage.foldername(name))[1] = 'redial' and (select private.staff_can('crm.manage')));

-- AI spend for Design is logged like chat and summaries.
alter table public.ai_usage drop constraint ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check
  check (feature in ('chat', 'summary', 'transcription', 'mcp', 'test', 'mirror', 'design'));

notify pgrst, 'reload schema';
