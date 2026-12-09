-- Design (step 6a): brand kits grow into design systems.
--   creative_brand_kits.copy           taglines and words to avoid
--   creative_brand_kit_versions        a snapshot of the kit at each save, to restore
--   one default kit for Redial's own designs (the house style)
-- Tokens, fonts, components and imagery already have columns (step 1).

alter table public.creative_brand_kits add column if not exists copy jsonb not null default '{}'::jsonb;
grant update (copy) on public.creative_brand_kits to authenticated;

-- At most one live default kit for Redial's own designs.
create unique index if not exists creative_brand_kits_one_default
  on public.creative_brand_kits ((workspace_id is null))
  where is_default and archived_at is null and workspace_id is null;

create table if not exists public.creative_brand_kit_versions (
  id uuid primary key default gen_random_uuid(),
  kit_id uuid not null references public.creative_brand_kits (id) on delete cascade,
  version integer not null check (version >= 1),
  snapshot jsonb not null,
  note text check (char_length(note) <= 200),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (kit_id, version)
);
create index if not exists creative_brand_kit_versions_created_by_idx on public.creative_brand_kit_versions (created_by);

grant select, insert, delete on public.creative_brand_kit_versions to authenticated;
alter table public.creative_brand_kit_versions enable row level security;

-- Versions follow their kit (whose policies limit Redial's own kits to staff).
create policy "creative_brand_kit_versions_select" on public.creative_brand_kit_versions for select to authenticated
  using (exists (select 1 from public.creative_brand_kits k where k.id = kit_id));
create policy "creative_brand_kit_versions_insert" on public.creative_brand_kit_versions for insert to authenticated
  with check ((select private.staff_can('crm.manage')) and exists (select 1 from public.creative_brand_kits k where k.id = kit_id));
create policy "creative_brand_kit_versions_delete" on public.creative_brand_kit_versions for delete to authenticated
  using ((select private.staff_can('crm.manage')) and exists (select 1 from public.creative_brand_kits k where k.id = kit_id));
