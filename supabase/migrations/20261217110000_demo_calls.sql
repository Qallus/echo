-- Homepage demo call: a visitor leaves their name, email and US mobile
-- number, proves the number with a texted code, and Ara (an AI) calls them.
-- Visitors have no account, so they never touch the table: two
-- security-definer functions do the work, with the limits built in.
--   * a number gets at most 3 codes an hour and 1 demo call a day
--   * a visitor (hashed IP) gets at most 5 attempts a day
--   * the whole site gets at most 300 attempts a day
-- Codes are HMAC'd with the notify secret (as channel_code_verify does), so a
-- hash someone stores by calling demo_call_start directly never matches.

create table public.demo_calls (
  id uuid primary key,
  first_name text not null check (length(first_name) between 1 and 60),
  last_name text not null check (length(last_name) between 1 and 60),
  email text not null check (length(email) <= 254 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  phone text not null check (phone ~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$'),
  ip_hash text not null,
  consent_text text not null,
  consent_at timestamptz not null default now(),
  code_hash text,
  code_expires_at timestamptz,
  code_attempts int not null default 0,
  verified_at timestamptz,
  status text not null default 'pending'
    check (status in ('pending', 'verified', 'calling', 'completed', 'failed')),
  call_sid text,
  called_at timestamptz,
  transcript jsonb,
  claimed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index demo_calls_phone on public.demo_calls (phone, created_at desc);
create index demo_calls_ip on public.demo_calls (ip_hash, created_at desc);
create index demo_calls_created on public.demo_calls (created_at desc);
create index demo_calls_claimed_by on public.demo_calls (claimed_by) where claimed_by is not null;

alter table public.demo_calls enable row level security;
grant all on public.demo_calls to service_role;
grant select on public.demo_calls to authenticated;
-- Only Super Admin reads them in the dashboard; visitors go through the functions.
create policy "demo_calls_super_admin" on public.demo_calls for select to authenticated
  using ((select private.is_super_admin()));

-- Start a demo: save the details and the code's hash. The caller (our route)
-- makes the id, texts the code and passes its hash. Returns ok, or the limit hit.
create function public.demo_call_start(
  demo uuid, first text, last text, mail text, mobile text, ip text, consent text, hash text
) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if demo is null or coalesce(trim(first), '') = '' or coalesce(trim(last), '') = ''
     or coalesce(ip, '') = '' or coalesce(consent, '') = '' or coalesce(hash, '') = '' then
    return 'invalid';
  end if;
  if mobile !~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$' then return 'not_us'; end if;
  if lower(trim(mail)) !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then return 'invalid'; end if;

  -- Serialize starts for one number so two at once can't both pass the limits.
  perform pg_advisory_xact_lock(hashtext('demo_call:' || mobile));

  if exists (select 1 from public.demo_calls where phone = mobile
             and called_at > now() - interval '1 day') then
    return 'called_today';
  end if;
  if (select count(*) from public.demo_calls where phone = mobile
      and created_at > now() - interval '1 hour') >= 3 then
    return 'too_many_codes';
  end if;
  if (select count(*) from public.demo_calls where ip_hash = ip
      and created_at > now() - interval '1 day') >= 5 then
    return 'too_many_tries';
  end if;
  if (select count(*) from public.demo_calls where created_at > now() - interval '1 day') >= 300 then
    return 'busy';
  end if;

  insert into public.demo_calls (id, first_name, last_name, email, phone, ip_hash, consent_text, code_hash, code_expires_at)
  values (demo, left(trim(first), 60), left(trim(last), 60), lower(trim(mail)), mobile, ip, consent, hash,
          now() + interval '10 minutes');
  return 'ok';
exception when unique_violation then
  return 'invalid';
end $$;
revoke execute on function public.demo_call_start(uuid, text, text, text, text, text, text, text) from public;
grant execute on function public.demo_call_start(uuid, text, text, text, text, text, text, text) to anon, authenticated;

-- Check the code. The database computes the hash with its own secret.
create function public.demo_call_verify(demo uuid, code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  d public.demo_calls;
begin
  select * into d from public.demo_calls where id = demo for update;
  if not found then return 'not_found'; end if;
  if d.verified_at is not null then return 'verified'; end if;
  if d.code_hash is null or d.code_expires_at < now() then return 'expired'; end if;
  if d.code_attempts >= 5 then return 'locked'; end if;
  if encode(extensions.hmac(demo::text || ':' || trim(code), private.notify_secret(), 'sha256'), 'hex') = d.code_hash then
    update public.demo_calls set verified_at = now(), status = 'verified', code_hash = null, code_expires_at = null
    where id = demo;
    return 'verified';
  end if;
  update public.demo_calls set code_attempts = code_attempts + 1 where id = demo;
  return 'wrong';
end $$;
revoke execute on function public.demo_call_verify(uuid, text) from public;
grant execute on function public.demo_call_verify(uuid, text) to anon, authenticated;
