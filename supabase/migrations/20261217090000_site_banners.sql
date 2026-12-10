-- Announcement bars above the public site's navigation. Staff with
-- content.manage create and change them (Admin -> Communications ->
-- Notifications, or the MCP). Visitors, signed in or not, read only the ones
-- that are on and inside their schedule; the newest matching one is shown.

create table public.site_banners (
  id uuid primary key default gen_random_uuid(),
  message text not null check (char_length(message) between 1 and 200),
  link_text text check (char_length(link_text) <= 40),
  link_url text check (char_length(link_url) <= 500 and (link_url ~ '^/' or link_url ~ '^https://')),
  bg_color text not null default '#18181b' check (bg_color ~ '^#[0-9a-fA-F]{6}$'),
  text_color text not null default '#ffffff' check (text_color ~ '^#[0-9a-fA-F]{6}$'),
  -- Path prefixes it shows on ('/' alone is the homepage); empty = every public page.
  pages text[] not null default '{}' check (cardinality(pages) <= 30),
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default false,
  dismissible boolean not null default true,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create index site_banners_live_idx on public.site_banners (updated_at desc) where active;

create trigger site_banners_updated_at before update on public.site_banners
  for each row execute function public.set_updated_at();

alter table public.site_banners enable row level security;

revoke all on public.site_banners from anon, authenticated;
grant select (id, message, link_text, link_url, bg_color, text_color, pages, starts_at, ends_at, active, dismissible, updated_at)
  on public.site_banners to anon;
grant select on public.site_banners to authenticated;
grant insert (message, link_text, link_url, bg_color, text_color, pages, starts_at, ends_at, active, dismissible),
  update (message, link_text, link_url, bg_color, text_color, pages, starts_at, ends_at, active, dismissible),
  delete on public.site_banners to authenticated;

create policy site_banners_select_live on public.site_banners for select to anon, authenticated
  using (active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
create policy site_banners_select_staff on public.site_banners for select to authenticated
  using ((select private.staff_can('content.manage')));
create policy site_banners_insert_staff on public.site_banners for insert to authenticated
  with check ((select private.staff_can('content.manage')));
create policy site_banners_update_staff on public.site_banners for update to authenticated
  using ((select private.staff_can('content.manage')))
  with check ((select private.staff_can('content.manage')));
create policy site_banners_delete_staff on public.site_banners for delete to authenticated
  using ((select private.staff_can('content.manage')));
