-- Design (step 10c): A/B tests on a design's landing page. Version A is the
-- design's current version; version B is another saved version (and, if set,
-- another headline). Each visitor sees one side, always the same one, and
-- views and leads are counted per side from when the test started.
-- New functions sit beside the step 7 ones (which keep working).

alter table public.creative_pages
  add column if not exists version_b_id uuid references public.creative_versions (id) on delete set null,
  add column if not exists image_url_b text check (image_url_b ~ '^https://' and char_length(image_url_b) <= 600),
  add column if not exists headline_b text check (char_length(headline_b) between 1 and 160),
  add column if not exists views_a integer not null default 0 check (views_a >= 0),
  add column if not exists views_b integer not null default 0 check (views_b >= 0),
  add column if not exists ab_started_at timestamptz;
create index if not exists creative_pages_version_b_idx on public.creative_pages (version_b_id);
grant update (version_b_id, image_url_b, headline_b, views_a, views_b, ab_started_at) on public.creative_pages to authenticated;

alter table public.creative_page_leads
  add column if not exists variant text not null default 'a' check (variant in ('a', 'b'));

-- The public page, one side of the test. p_variant is picked by the page
-- (the same for the same visitor); without a test it's always A.
create or replace function public.creative_page_view(p_slug text, p_variant text)
returns table (headline text, body text, cta text, image_url text, variant text)
language plpgsql security definer set search_path = ''
as $$
declare
  v text := case when p_variant = 'b' then 'b' else 'a' end;
begin
  return query
    update public.creative_pages p set
      views = p.views + 1,
      views_a = p.views_a + (case when p.image_url_b is not null and v = 'a' then 1 else 0 end),
      views_b = p.views_b + (case when p.image_url_b is not null and v = 'b' then 1 else 0 end)
    where p.slug = lower(p_slug) and p.published
    returning
      case when p.image_url_b is not null and v = 'b' then coalesce(p.headline_b, p.headline) else p.headline end,
      p.body, p.cta,
      case when p.image_url_b is not null and v = 'b' then p.image_url_b else p.image_url end,
      case when p.image_url_b is not null then v else 'a' end;
end $$;

-- The lead form, with the side the visitor saw. Same checks as step 7's.
create or replace function public.creative_page_lead(p_slug text, p_name text, p_email text, p_phone text, p_message text, p_variant text)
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
  v_side text;
begin
  select * into pg from public.creative_pages where slug = lower(p_slug) and published;
  if pg.id is null then raise exception 'This page isn''t taking details right now' using errcode = '22023'; end if;
  v_side := case when pg.image_url_b is not null and p_variant = 'b' then 'b' else 'a' end;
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
  insert into public.creative_page_leads (page_id, name, email, phone, message, contact_id, variant)
  values (pg.id, v_name, nullif(v_email, ''), v_phone, v_message, v_contact, v_side);
  insert into public.crm_activities (kind, body, contact_id, direction)
  values ('note', left('Filled in the form on the landing page for "' || coalesce(v_title, 'a design') || '" (/d/' || pg.slug || ').'
          || coalesce(E'\n\n' || v_message, ''), 4000), v_contact, 'inbound');
  if pg.created_by is not null then
    perform private.notify(pg.created_by, 'design_lead', left('New lead from your page: ' || v_name, 200),
      left(coalesce(nullif(v_email, ''), v_phone, ''), 1000), '/admin/contacts/' || v_contact, '{}'::jsonb);
  end if;
end $$;

revoke all on function public.creative_page_view(text, text) from public;
revoke all on function public.creative_page_lead(text, text, text, text, text, text) from public;
grant execute on function public.creative_page_view(text, text) to anon, authenticated;
grant execute on function public.creative_page_lead(text, text, text, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
