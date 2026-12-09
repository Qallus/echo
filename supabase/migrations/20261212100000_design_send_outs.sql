-- Design step 7: send-outs.
-- 1. Public copies. Designs stay private; a PNG is copied to the public
--    'creative-share' bucket only when it's shared or sent (social, email,
--    MMS, landing page), and recorded as a creative_assets row of kind 'share'.
-- 2. Landing pages (/d/<slug>): one per design, with a lead form. Visitors
--    read and submit through security definer functions; leads become CRM
--    contacts (Redial's own, workspace_id null) and the design's maker is notified.

alter table public.creative_assets drop constraint if exists creative_assets_kind_check;
alter table public.creative_assets add constraint creative_assets_kind_check
  check (kind in ('art', 'upload', 'render', 'mockup', 'print', 'share'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('creative-share', 'creative-share', true, 10485760, array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

-- Public bucket: anyone can read by URL. Only staff add or remove copies.
create policy "creative_share_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'creative-share' and (storage.foldername(name))[1] = 'redial' and (select private.staff_can('crm.manage')));
create policy "creative_share_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'creative-share' and (storage.foldername(name))[1] = 'redial' and (select private.staff_can('crm.manage')));

create table if not exists public.creative_pages (
  id uuid primary key default gen_random_uuid(),
  creative_id uuid not null unique references public.creatives (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$'),
  headline text not null check (char_length(headline) between 1 and 160),
  body text check (char_length(body) <= 2000),
  cta text not null default 'Get in touch' check (char_length(cta) between 1 and 40),
  image_url text not null check (image_url ~ '^https://' and char_length(image_url) <= 600),
  published boolean not null default false,
  views integer not null default 0 check (views >= 0),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (workspace_id is null)
);
create index if not exists creative_pages_created_by_idx on public.creative_pages (created_by);
create index if not exists creative_pages_workspace_idx on public.creative_pages (workspace_id);
create trigger creative_pages_updated_at before update on public.creative_pages
  for each row execute function public.set_updated_at();

create table if not exists public.creative_page_leads (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.creative_pages (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  email text check (char_length(email) <= 320),
  phone text check (char_length(phone) <= 40),
  message text check (char_length(message) <= 2000),
  contact_id uuid references public.crm_contacts (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists creative_page_leads_page_idx on public.creative_page_leads (page_id, created_at desc);
create index if not exists creative_page_leads_contact_idx on public.creative_page_leads (contact_id);
create index if not exists creative_page_leads_email_idx on public.creative_page_leads (lower(email), created_at);

revoke all on public.creative_pages, public.creative_page_leads from anon, authenticated;
grant select, insert, delete on public.creative_pages to authenticated;
grant update (slug, headline, body, cta, image_url, published) on public.creative_pages to authenticated;
grant select, delete on public.creative_page_leads to authenticated;

alter table public.creative_pages enable row level security;
alter table public.creative_page_leads enable row level security;

create policy "creative_pages_select" on public.creative_pages for select to authenticated
  using (workspace_id is null and (select private.staff_can('crm.view')));
create policy "creative_pages_insert" on public.creative_pages for insert to authenticated
  with check (workspace_id is null and (select private.staff_can('crm.manage')) and exists (select 1 from public.creatives c where c.id = creative_id));
create policy "creative_pages_update" on public.creative_pages for update to authenticated
  using (workspace_id is null and (select private.staff_can('crm.manage')))
  with check (workspace_id is null and (select private.staff_can('crm.manage')));
create policy "creative_pages_delete" on public.creative_pages for delete to authenticated
  using (workspace_id is null and (select private.staff_can('crm.manage')));

create policy "creative_page_leads_select" on public.creative_page_leads for select to authenticated
  using (exists (select 1 from public.creative_pages p where p.id = page_id));
create policy "creative_page_leads_delete" on public.creative_page_leads for delete to authenticated
  using ((select private.staff_can('crm.manage')) and exists (select 1 from public.creative_pages p where p.id = page_id));

-- The public page: only published ones. Counts the visit.
create or replace function public.creative_page_open(p_slug text)
returns table (headline text, body text, cta text, image_url text)
language plpgsql security definer set search_path = ''
as $$
begin
  return query
    update public.creative_pages p set views = p.views + 1
    where p.slug = lower(p_slug) and p.published
    returning p.headline, p.body, p.cta, p.image_url;
end $$;

-- The lead form. Finds the contact by email or adds a lead, logs it on the
-- contact's timeline and tells the design's maker.
create or replace function public.creative_page_lead(p_slug text, p_name text, p_email text, p_phone text, p_message text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  pg public.creative_pages;
  v_title text;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_phone text := left(nullif(trim(coalesce(p_phone, '')), ''), 40);
  v_name text := left(trim(coalesce(p_name, '')), 200);
  v_message text := left(nullif(trim(coalesce(p_message, '')), ''), 2000);
  v_contact uuid;
begin
  select * into pg from public.creative_pages where slug = lower(p_slug) and published;
  if pg.id is null then raise exception 'This page isn''t taking details right now' using errcode = '22023'; end if;
  if v_name = '' then raise exception 'Enter your name' using errcode = '22023'; end if;
  if v_email = '' and v_phone is null then raise exception 'Enter an email or phone number' using errcode = '22023'; end if;
  if v_email <> '' and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Enter a valid email address' using errcode = '22023'; end if;
  if v_email <> '' and (select count(*) from public.creative_page_leads where lower(email) = v_email and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Thanks, we already have your details.' using errcode = '54000';
  end if;
  if (select count(*) from public.creative_page_leads where page_id = pg.id and created_at > now() - interval '1 hour') >= 100 then
    raise exception 'Too many requests right now. Try again later.' using errcode = '54000';
  end if;
  select title into v_title from public.creatives where id = pg.creative_id;

  if v_email <> '' then select id into v_contact from public.crm_contacts where workspace_id is null and lower(email) = v_email limit 1; end if;
  if v_contact is null then
    insert into public.crm_contacts (first_name, last_name, email, phone, source, role, lead_status, owner_id, notes)
    values (split_part(v_name, ' ', 1), nullif(substr(v_name, length(split_part(v_name, ' ', 1)) + 2), ''), nullif(v_email, ''),
            v_phone, 'Design landing page', 'lead', 'new', pg.created_by, v_message)
    returning id into v_contact;
  end if;
  insert into public.creative_page_leads (page_id, name, email, phone, message, contact_id)
  values (pg.id, v_name, nullif(v_email, ''), v_phone, v_message, v_contact);
  insert into public.crm_activities (kind, body, contact_id, direction)
  values ('note', left('Filled in the form on the landing page for "' || coalesce(v_title, 'a design') || '" (/d/' || pg.slug || ').'
          || coalesce(E'\n\n' || v_message, ''), 4000), v_contact, 'inbound');
  if pg.created_by is not null then
    perform private.notify(pg.created_by, 'design_lead', left('New lead from your page: ' || v_name, 200),
      left(coalesce(nullif(v_email, ''), v_phone, ''), 1000), '/admin/contacts/' || v_contact, '{}'::jsonb);
  end if;
end $$;

revoke all on function public.creative_page_open(text) from public;
revoke all on function public.creative_page_lead(text, text, text, text, text) from public;
grant execute on function public.creative_page_open(text) to anon, authenticated;
grant execute on function public.creative_page_lead(text, text, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
