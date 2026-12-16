-- Outbound AI calls, step 1: who may be called, and the campaign records.
-- Rules (decided 2026-12-15): the AI only calls people with saved call
-- consent, existing clients (informational calls), or business landlines;
-- every call says it's an AI and offers an opt-out. These tables follow the
-- CRM's two owners: workspace_id null = Redial staff's own CRM, otherwise a
-- workspace's CRM (private.crm_access / crm_manage decide).

-- "+15551234567" from what people type; null when it can't be a phone number.
create or replace function private.to_e164(raw text) returns text
language sql immutable set search_path = '' as $$
  select case
    when raw is null then null
    when trim(raw) ~ '^\+[1-9][0-9]{7,14}$' then trim(raw)
    when length(regexp_replace(raw, '\D', '', 'g')) = 10 then '+1' || regexp_replace(raw, '\D', '', 'g')
    when length(regexp_replace(raw, '\D', '', 'g')) = 11 and left(regexp_replace(raw, '\D', '', 'g'), 1) = '1' then '+' || regexp_replace(raw, '\D', '', 'g')
    else null end;
$$;

-- Saved permission to call a number. Express consent covers informational
-- calls (reminders, check-ins); sales calls need written consent.
-- Business users manage their own records: 'prior_consent' is consent they
-- collected before Redial (old forms, paper, another CRM) and
-- 'business_landline' is a number they confirm is a business landline. Both
-- are the user's own statement, kept with who added it and their note.
create table public.call_consents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  contact_id uuid references public.crm_contacts(id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  kind text not null check (kind in ('express', 'written')),
  purpose text not null check (purpose in ('informational', 'marketing', 'both')),
  source text not null check (source in ('web_form', 'booking', 'callback_request', 'text_yes', 'verbal_on_call', 'import', 'manual', 'prior_consent', 'business_landline')),
  evidence text not null check (char_length(evidence) between 3 and 2000),
  captured_at timestamptz not null default now(),
  captured_by uuid default auth.uid() references auth.users(id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index call_consents_phone_idx on public.call_consents (workspace_id, phone) where revoked_at is null;
create index call_consents_contact_idx on public.call_consents (contact_id) where contact_id is not null;
create index call_consents_captured_by_idx on public.call_consents (captured_by);
create index call_consents_revoked_by_idx on public.call_consents (revoked_by);

-- Numbers the AI must never call (asked on a call, pressed a key, or added by hand).
create table public.call_do_not_call (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  contact_id uuid references public.crm_contacts(id) on delete set null,
  source text not null check (source in ('spoken_on_call', 'keypress', 'manual', 'text_stop')),
  reason text check (char_length(reason) <= 500),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique nulls not distinct (workspace_id, phone)
);
create index call_do_not_call_contact_idx on public.call_do_not_call (contact_id) where contact_id is not null;
create index call_do_not_call_created_by_idx on public.call_do_not_call (created_by);

-- Carrier lookups (Twilio Line Type Intelligence), shared and kept 90 days.
-- Only the server's dialer writes here, so nobody can mark a mobile number
-- as a landline to get around the consent rule.
create table public.phone_line_types (
  phone text primary key check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  valid boolean,
  line_type text check (char_length(line_type) <= 40),
  carrier text check (char_length(carrier) <= 200),
  checked_at timestamptz not null default now()
);

-- A list of people for the AI to call, with one job and one script.
create table public.outbound_campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  job text not null check (job in ('follow_up', 'reminder', 'check_in', 're_engage')),
  goal text check (char_length(goal) <= 2000),
  flow_id uuid references public.call_flows(id) on delete set null,
  line_id uuid references public.redial_lines(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'running', 'paused', 'completed', 'canceled')),
  audience jsonb check (audience is null or (jsonb_typeof(audience) = 'object' and pg_column_size(audience) < 8192)),
  -- Calling window, in each person's own time zone. 8am-8pm is the widest any
  -- US state allows; the default is 9am-8pm on weekdays.
  call_days smallint[] not null default '{1,2,3,4,5}' check (call_days <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(call_days) between 1 and 7),
  window_start smallint not null default 9 check (window_start between 8 and 19),
  window_end smallint not null default 20 check (window_end between 9 and 20),
  start_at timestamptz,
  end_at timestamptz,
  max_concurrent smallint not null default 1 check (max_concurrent between 1 and 5),
  max_per_hour smallint not null default 20 check (max_per_hour between 1 and 120),
  max_attempts smallint not null default 2 check (max_attempts between 1 and 5),
  retry_hours smallint not null default 24 check (retry_hours between 1 and 168),
  voicemail text not null default 'message' check (voicemail in ('message', 'hang_up')),
  voicemail_message text check (char_length(voicemail_message) <= 600),
  max_seconds smallint not null default 240 check (max_seconds between 30 and 900),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (window_end > window_start),
  check (end_at is null or start_at is null or end_at > start_at)
);
create index outbound_campaigns_workspace_idx on public.outbound_campaigns (workspace_id, created_at desc);
create index outbound_campaigns_owner_idx on public.outbound_campaigns (owner_id);
create index outbound_campaigns_flow_idx on public.outbound_campaigns (flow_id) where flow_id is not null;
create index outbound_campaigns_line_idx on public.outbound_campaigns (line_id) where line_id is not null;
create index outbound_campaigns_running_idx on public.outbound_campaigns (status) where status = 'running';

-- One person in a campaign.
create table public.outbound_targets (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.outbound_campaigns(id) on delete cascade,
  contact_id uuid not null references public.crm_contacts(id) on delete cascade,
  phone text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  timezone text check (char_length(timezone) <= 60),
  status text not null default 'queued' check (status in ('queued', 'calling', 'done', 'skipped', 'failed', 'canceled')),
  attempts smallint not null default 0,
  next_attempt_at timestamptz,
  outcome text check (outcome in ('booked', 'confirmed', 'rescheduled', 'canceled', 'qualified', 'not_interested', 'callback_requested',
    'voicemail', 'no_answer', 'busy', 'wrong_number', 'opted_out', 'transferred', 'completed')),
  skip_reason text check (char_length(skip_reason) <= 200),
  last_call_id uuid references public.redial_calls(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, contact_id)
);
create index outbound_targets_due_idx on public.outbound_targets (campaign_id, next_attempt_at) where status = 'queued';
create index outbound_targets_contact_idx on public.outbound_targets (contact_id);
create index outbound_targets_call_idx on public.outbound_targets (last_call_id) where last_call_id is not null;

-- Existing tables: call trees can be outbound scripts; calls know their campaign.
alter table public.call_flows add column kind text not null default 'inbound' check (kind in ('inbound', 'outbound'));
alter table public.redial_calls
  add column campaign_id uuid references public.outbound_campaigns(id) on delete set null,
  add column target_id uuid references public.outbound_targets(id) on delete set null,
  add column outcome text check (char_length(outcome) <= 40);
create index redial_calls_campaign_idx on public.redial_calls (campaign_id) where campaign_id is not null;
create index redial_calls_target_idx on public.redial_calls (target_id) where target_id is not null;

-- Grants: signed-in users; RLS decides the rows. Line types are read-only.
grant select, insert, update on public.call_consents to authenticated;
grant select, insert, delete on public.call_do_not_call to authenticated;
grant select on public.phone_line_types to authenticated;
grant select, insert, update, delete on public.outbound_campaigns to authenticated;
grant select, insert, update, delete on public.outbound_targets to authenticated;

alter table public.call_consents enable row level security;
alter table public.call_do_not_call enable row level security;
alter table public.phone_line_types enable row level security;
alter table public.outbound_campaigns enable row level security;
alter table public.outbound_targets enable row level security;

-- Consent: seen and added by anyone in the CRM; never deleted (revoke instead,
-- so there is always a record of what was given and when).
create policy call_consents_select on public.call_consents for select to authenticated
  using ((select private.crm_access(workspace_id, 'crm.view')));
create policy call_consents_insert on public.call_consents for insert to authenticated
  with check ((select private.crm_access(workspace_id, 'crm.manage')) and captured_by = (select auth.uid()) and revoked_at is null);
create policy call_consents_update on public.call_consents for update to authenticated
  using ((select private.crm_access(workspace_id, 'crm.manage')))
  with check ((select private.crm_access(workspace_id, 'crm.manage')));

-- Do not call: anyone in the CRM adds; only owners/admins (or staff managers) remove.
create policy call_do_not_call_select on public.call_do_not_call for select to authenticated
  using ((select private.crm_access(workspace_id, 'crm.view')));
create policy call_do_not_call_insert on public.call_do_not_call for insert to authenticated
  with check ((select private.crm_access(workspace_id, 'crm.manage')));
create policy call_do_not_call_delete on public.call_do_not_call for delete to authenticated
  using ((select private.crm_manage(workspace_id, 'crm.manage')));

create policy phone_line_types_select on public.phone_line_types for select to authenticated using (true);

-- Campaigns: seen by the CRM; made by its members on a line they own;
-- changed by the owner or an owner/admin.
create policy outbound_campaigns_select on public.outbound_campaigns for select to authenticated
  using ((select private.crm_access(workspace_id, 'crm.view')));
create policy outbound_campaigns_insert on public.outbound_campaigns for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and (select private.crm_access(workspace_id, 'crm.manage'))
    and (line_id is null or exists (select 1 from public.redial_lines l where l.id = line_id and l.owner_id = (select auth.uid())))
  );
create policy outbound_campaigns_update on public.outbound_campaigns for update to authenticated
  using ((select private.crm_access(workspace_id, 'crm.manage')) and (owner_id = (select auth.uid()) or (select private.crm_manage(workspace_id, 'crm.manage'))))
  with check (
    (select private.crm_access(workspace_id, 'crm.manage')) and (owner_id = (select auth.uid()) or (select private.crm_manage(workspace_id, 'crm.manage')))
    and (line_id is null or exists (select 1 from public.redial_lines l where l.id = line_id and l.owner_id = outbound_campaigns.owner_id))
  );
create policy outbound_campaigns_delete on public.outbound_campaigns for delete to authenticated
  using ((select private.crm_access(workspace_id, 'crm.manage')) and (owner_id = (select auth.uid()) or (select private.crm_manage(workspace_id, 'crm.manage'))));

-- Targets follow their campaign.
create or replace function private.outbound_campaign_access(c uuid, manage boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.outbound_campaigns o where o.id = c and (
      case when manage then private.crm_access(o.workspace_id, 'crm.manage') and (o.owner_id = (select auth.uid()) or private.crm_manage(o.workspace_id, 'crm.manage'))
      else private.crm_access(o.workspace_id, 'crm.view') end)
  );
$$;
revoke all on function private.outbound_campaign_access(uuid, boolean) from public;
grant execute on function private.outbound_campaign_access(uuid, boolean) to authenticated;

create policy outbound_targets_select on public.outbound_targets for select to authenticated
  using ((select private.outbound_campaign_access(campaign_id, false)));
create policy outbound_targets_insert on public.outbound_targets for insert to authenticated
  with check (
    (select private.outbound_campaign_access(campaign_id, true))
    and exists (select 1 from public.crm_contacts k join public.outbound_campaigns o on o.id = campaign_id
                where k.id = contact_id and k.workspace_id is not distinct from o.workspace_id)
  );
create policy outbound_targets_update on public.outbound_targets for update to authenticated
  using ((select private.outbound_campaign_access(campaign_id, true)))
  with check ((select private.outbound_campaign_access(campaign_id, true)));
create policy outbound_targets_delete on public.outbound_targets for delete to authenticated
  using ((select private.outbound_campaign_access(campaign_id, true)));

create trigger outbound_campaigns_updated_at before update on public.outbound_campaigns
  for each row execute function public.set_updated_at();
create trigger outbound_targets_updated_at before update on public.outbound_targets
  for each row execute function public.set_updated_at();

-- Of these numbers, which may the AI not call in this CRM? (Its do-not-call
-- list, or the number texted STOP.) Text opt-outs are staff-only to read, so
-- this answers only for numbers the caller asks about.
create or replace function public.outbound_blocked_phones(p_workspace uuid, p_phones text[])
returns table (phone text, reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.crm_access(p_workspace, 'crm.view') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if cardinality(p_phones) > 5000 then raise exception 'Too many numbers' using errcode = '22023'; end if;
  return query
    select d.phone, 'do_not_call'::text from public.call_do_not_call d
      where d.workspace_id is not distinct from p_workspace and d.phone = any (p_phones)
    union
    select o.number, 'texted_stop'::text from public.phone_opt_outs o where o.number = any (p_phones);
end $$;
revoke all on function public.outbound_blocked_phones(uuid, text[]) from public, anon;
grant execute on function public.outbound_blocked_phones(uuid, text[]) to authenticated;

-- Booking with a phone number = consent to informational calls about that
-- appointment (the booking form says so). Bookings are Redial staff's.
create or replace function private.booking_call_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_phone text := private.to_e164(new.phone);
begin
  if v_phone is not null then
    insert into public.call_consents (workspace_id, contact_id, phone, kind, purpose, source, evidence, captured_by)
    values (null, new.contact_id, v_phone, 'express', 'informational', 'booking',
      left('Gave this number when booking "' || coalesce(new.title, 'a meeting') || '" for ' || to_char(new.starts_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC. '
        || 'The booking form says: "By adding a phone number you agree to a reminder text or call about this appointment, which may come from our AI assistant."', 2000),
      null);
  end if;
  return new;
end $$;
create trigger bookings_call_consent after insert on public.bookings
  for each row execute function private.booking_call_consent();

-- The website contact form: an unticked box asks for written consent to calls
-- and texts about the inquiry, including from an AI assistant.
drop function if exists public.submit_contact_form(text, text, text, text, text, text);
create or replace function public.submit_contact_form(p_name text, p_email text, p_phone text, p_company text, p_topic text, p_message text, p_call_consent boolean default false)
returns void
language plpgsql security definer set search_path = '' as $function$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := left(trim(coalesce(p_name, '')), 200);
  v_body text := left(trim(coalesce(p_message, '')), 10000);
  v_phone text := private.to_e164(p_phone);
begin
  if v_name = '' or v_body = '' then raise exception 'Name and message are required' using errcode = '22023'; end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or char_length(v_email) > 200 then raise exception 'Enter a valid email address' using errcode = '22023'; end if;
  if (select count(*) from public.inbox_messages where lower(from_email) = v_email and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many messages. Try again later.' using errcode = '54000';
  end if;
  insert into public.inbox_messages (channel, from_name, from_email, phone, company, topic, subject, body)
  values ('form', v_name, v_email, left(nullif(trim(p_phone), ''), 40), left(nullif(trim(p_company), ''), 200),
          left(nullif(trim(p_topic), ''), 60), left('Website: ' || coalesce(nullif(trim(p_topic), ''), 'Contact'), 300), v_body);
  if coalesce(p_call_consent, false) and v_phone is not null then
    insert into public.call_consents (workspace_id, phone, kind, purpose, source, evidence, captured_by)
    values (null, v_phone, 'written', 'both', 'web_form',
      left(v_name || ' <' || v_email || '> ticked on the website contact form: "Yes, Redial may call or text me at this number about my inquiry and its services, including with an AI assistant. Consent isn''t required to buy anything, and I can opt out anytime."', 2000),
      null);
  end if;
end $function$;
revoke all on function public.submit_contact_form(text, text, text, text, text, text, boolean) from public;
grant execute on function public.submit_contact_form(text, text, text, text, text, text, boolean) to anon, authenticated;
