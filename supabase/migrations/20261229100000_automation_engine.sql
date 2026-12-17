-- Automations engine (step 2 of docs/AUTOMATIONS_CANVAS_PLAN.md).
--
-- * automation_enrollments: one person going through one automation. Pinned
--   to the version they entered on; wake_at is when the engine looks at them
--   next. locked_until is a short lease so two engine runs never move the
--   same person at once.
-- * automation_steps: what each block did for that person. idem is unique, so
--   a retried run can't send the same text or email twice.
-- * automation_events: CRM changes waiting to start enrollments, written by
--   triggers on crm_contacts / crm_deals (so imports, the API and MCP count
--   too) only while the workspace has a live automation.
--
-- The engine runs as the service role (/api/automations/run, called by these
-- triggers through pg_net, and /api/cron/automations every minute). Members
-- read their workspace's enrollments and steps; adding and removing people
-- goes through automation_enroll / automation_exit.

create table public.automation_enrollments (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.automations (id) on delete cascade,
  version_id uuid not null references public.automation_versions (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  contact_id uuid not null references public.crm_contacts (id) on delete cascade,
  deal_id uuid references public.crm_deals (id) on delete set null,
  status text not null default 'active' check (status in ('active', 'done', 'exited', 'failed')),
  node text,
  wake_at timestamptz not null default now(),
  vars jsonb not null default '{}'::jsonb check (jsonb_typeof(vars) = 'object' and pg_column_size(vars) < 65536),
  source text not null default 'trigger' check (source in ('trigger', 'manual')),
  added_by uuid references auth.users (id) on delete set null,
  locked_until timestamptz,
  entered_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  exited_at timestamptz,
  exit_reason text check (char_length(exit_reason) <= 300)
);
create index automation_enrollments_due_idx on public.automation_enrollments (wake_at) where status = 'active';
create index automation_enrollments_automation_idx on public.automation_enrollments (automation_id, entered_at desc);
create index automation_enrollments_contact_idx on public.automation_enrollments (contact_id, automation_id);
create index automation_enrollments_version_idx on public.automation_enrollments (version_id);
create index automation_enrollments_workspace_idx on public.automation_enrollments (workspace_id);
create index automation_enrollments_deal_idx on public.automation_enrollments (deal_id);
create index automation_enrollments_added_by_idx on public.automation_enrollments (added_by);

create table public.automation_steps (
  id bigint generated always as identity primary key,
  enrollment_id uuid not null references public.automation_enrollments (id) on delete cascade,
  automation_id uuid not null references public.automations (id) on delete cascade,
  contact_id uuid references public.crm_contacts (id) on delete cascade,
  node text not null,
  type text not null,
  status text not null check (status in ('started', 'done', 'skipped', 'failed', 'waiting')),
  output text,
  detail text check (char_length(detail) <= 1000),
  counted boolean not null default false, -- a marketing text or email (daily cap)
  idem text not null unique,
  created_at timestamptz not null default now()
);
create index automation_steps_enrollment_idx on public.automation_steps (enrollment_id, id);
create index automation_steps_automation_idx on public.automation_steps (automation_id, node);
create index automation_steps_cap_idx on public.automation_steps (contact_id, created_at) where counted;

create table public.automation_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('lead_created', 'tag_added', 'tag_removed', 'lead_status', 'deal_added', 'deal_stage')),
  contact_id uuid references public.crm_contacts (id) on delete cascade,
  deal_id uuid references public.crm_deals (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index automation_events_pending_idx on public.automation_events (id) where processed_at is null;
create index automation_events_workspace_idx on public.automation_events (workspace_id);
create index automation_events_contact_idx on public.automation_events (contact_id);
create index automation_events_deal_idx on public.automation_events (deal_id);

revoke all on public.automation_enrollments, public.automation_steps, public.automation_events from anon, authenticated;
grant select on public.automation_enrollments, public.automation_steps to authenticated;
grant all on public.automation_enrollments, public.automation_steps, public.automation_events to service_role;

alter table public.automation_enrollments enable row level security;
alter table public.automation_steps enable row level security;
alter table public.automation_events enable row level security;

create policy automation_enrollments_select on public.automation_enrollments for select to authenticated
  using ((select private.can_view_automation(workspace_id)) and workspace_id is not null);
create policy automation_steps_select on public.automation_steps for select to authenticated
  using (exists (select 1 from public.automation_enrollments e where e.id = enrollment_id and e.workspace_id is not null and (select private.can_view_automation(e.workspace_id))));

-- Tell the app there is work (same URL and secret as notification delivery).
create function private.automation_ping() returns void
language plpgsql security definer set search_path = '' as $$
declare
  url text;
  secret text;
begin
  url := (select decrypted_secret from vault.decrypted_secrets where name = 'notify_deliver_url' limit 1);
  secret := private.notify_secret();
  if url is null or secret is null then return; end if;
  perform net.http_post(
    url := replace(url, '/api/notifications/deliver', '/api/automations/run'),
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Echo-Secret', secret),
    timeout_milliseconds := 10000
  );
exception when others then
  raise warning 'automation_ping: %', sqlerrm;
end $$;
revoke execute on function private.automation_ping() from public, anon, authenticated;

-- Is anything live in this workspace? Keeps events from piling up otherwise.
create function private.automations_live(p_ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_ws is not null and exists (select 1 from public.automations a where a.workspace_id = p_ws and a.status = 'live');
$$;
revoke execute on function private.automations_live(uuid) from public, anon, authenticated;

-- CRM changes -> events. Statement-level, so an import of 500 leads is one
-- insert and one ping.
create function private.automation_contacts_inserted() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int; m int;
begin
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  select c.workspace_id, 'lead_created', c.id, jsonb_build_object('source', coalesce(c.source, ''))
  from new_rows c where c.role = 'lead' and private.automations_live(c.workspace_id);
  get diagnostics n = row_count;
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  select c.workspace_id, 'tag_added', c.id, jsonb_build_object('tag', t)
  from new_rows c cross join lateral unnest(c.tags) t where private.automations_live(c.workspace_id);
  get diagnostics m = row_count;
  if n + m > 0 then perform private.automation_ping(); end if;
  return null;
exception when others then
  raise warning 'automation_contacts_inserted: %', sqlerrm;
  return null;
end $$;

create function private.automation_contacts_updated() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int := 0; m int;
begin
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  select c.workspace_id, 'tag_added', c.id, jsonb_build_object('tag', t)
  from new_rows c join old_rows o on o.id = c.id cross join lateral unnest(c.tags) t
  where not (t = any (o.tags)) and private.automations_live(c.workspace_id);
  get diagnostics m = row_count; n := n + m;
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  select c.workspace_id, 'tag_removed', c.id, jsonb_build_object('tag', t)
  from new_rows c join old_rows o on o.id = c.id cross join lateral unnest(o.tags) t
  where not (t = any (c.tags)) and private.automations_live(c.workspace_id);
  get diagnostics m = row_count; n := n + m;
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  select c.workspace_id, 'lead_status', c.id, jsonb_build_object('status', c.lead_status)
  from new_rows c join old_rows o on o.id = c.id
  where c.lead_status is distinct from o.lead_status and c.lead_status is not null and private.automations_live(c.workspace_id);
  get diagnostics m = row_count; n := n + m;
  -- Becoming a lead counts as a new lead.
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  select c.workspace_id, 'lead_created', c.id, jsonb_build_object('source', coalesce(c.source, ''))
  from new_rows c join old_rows o on o.id = c.id
  where c.role = 'lead' and o.role <> 'lead' and private.automations_live(c.workspace_id);
  get diagnostics m = row_count; n := n + m;
  if n > 0 then perform private.automation_ping(); end if;
  return null;
exception when others then
  raise warning 'automation_contacts_updated: %', sqlerrm;
  return null;
end $$;

create function private.automation_deals_inserted() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.automation_events (workspace_id, kind, contact_id, deal_id, data)
  select d.workspace_id, 'deal_added', d.contact_id, d.id, jsonb_build_object('stage', d.stage)
  from new_rows d where d.contact_id is not null and private.automations_live(d.workspace_id);
  get diagnostics n = row_count;
  if n > 0 then perform private.automation_ping(); end if;
  return null;
exception when others then
  raise warning 'automation_deals_inserted: %', sqlerrm;
  return null;
end $$;

create function private.automation_deals_updated() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.automation_events (workspace_id, kind, contact_id, deal_id, data)
  select d.workspace_id, 'deal_stage', d.contact_id, d.id, jsonb_build_object('stage', d.stage, 'from', o.stage)
  from new_rows d join old_rows o on o.id = d.id
  where d.stage is distinct from o.stage and d.contact_id is not null and private.automations_live(d.workspace_id);
  get diagnostics n = row_count;
  if n > 0 then perform private.automation_ping(); end if;
  return null;
exception when others then
  raise warning 'automation_deals_updated: %', sqlerrm;
  return null;
end $$;

revoke execute on function private.automation_contacts_inserted(), private.automation_contacts_updated(),
  private.automation_deals_inserted(), private.automation_deals_updated() from public, anon, authenticated;

create trigger crm_contacts_automation_insert after insert on public.crm_contacts
  referencing new table as new_rows for each statement execute function private.automation_contacts_inserted();
create trigger crm_contacts_automation_update after update on public.crm_contacts
  referencing old table as old_rows new table as new_rows for each statement execute function private.automation_contacts_updated();
create trigger crm_deals_automation_insert after insert on public.crm_deals
  referencing new table as new_rows for each statement execute function private.automation_deals_inserted();
create trigger crm_deals_automation_update after update on public.crm_deals
  referencing old table as old_rows new table as new_rows for each statement execute function private.automation_deals_updated();

-- Engine: claim people who are due (service role only).
create function public.automation_claim(p_limit integer default 50, p_lease_seconds integer default 120)
returns setof public.automation_enrollments
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.role()) <> 'service_role' then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query
  update public.automation_enrollments e set locked_until = now() + make_interval(secs => p_lease_seconds)
  where e.id in (
    select x.id from public.automation_enrollments x
    join public.automations a on a.id = x.automation_id
    where x.status = 'active' and x.wake_at <= now() and (x.locked_until is null or x.locked_until < now()) and a.status = 'live'
    order by x.wake_at
    limit least(greatest(p_limit, 1), 500)
    for update of x skip locked
  )
  returning e.*;
end $$;

create function public.automation_claim_events(p_limit integer default 200)
returns setof public.automation_events
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.role()) <> 'service_role' then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query
  update public.automation_events ev set processed_at = now()
  where ev.id in (
    select x.id from public.automation_events x where x.processed_at is null
    order by x.id limit least(greatest(p_limit, 1), 1000)
    for update skip locked
  )
  returning ev.*;
end $$;
revoke execute on function public.automation_claim(integer, integer), public.automation_claim_events(integer) from public, anon, authenticated;
grant execute on function public.automation_claim(integer, integer), public.automation_claim_events(integer) to service_role;

-- Add people by hand (the "Added by hand" trigger). Only live automations
-- that start with it, only contacts in the same workspace, and not people
-- already going through it.
create function public.automation_enroll(p_automation uuid, p_contacts uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid;
  v_status text;
  v_version uuid;
  v_def jsonb;
  v_start text;
  n int;
begin
  select a.workspace_id, a.status, a.published_version_id into v_ws, v_status, v_version from public.automations a where a.id = p_automation;
  if not found or v_ws is null or not private.can_edit_automation(v_ws) then raise exception 'You can''t change this automation.' using errcode = '42501'; end if;
  if v_status <> 'live' then raise exception 'Publish the automation (and resume it if paused) first.' using errcode = '22023'; end if;
  select definition into v_def from public.automation_versions where id = v_version;
  select nd -> 'next' ->> 'next' into v_start from jsonb_array_elements(v_def -> 'nodes') nd where nd ->> 'type' = 'trigger.manual' limit 1;
  if not exists (select 1 from jsonb_array_elements(v_def -> 'nodes') nd where nd ->> 'type' = 'trigger.manual') then
    raise exception 'This automation doesn''t start with "Added by hand".' using errcode = '22023';
  end if;
  if cardinality(p_contacts) > 500 then raise exception 'Up to 500 people at a time.' using errcode = '22023'; end if;
  insert into public.automation_enrollments (automation_id, version_id, workspace_id, contact_id, node, status, source, added_by, exited_at, exit_reason)
  select p_automation, v_version, v_ws, c.id, v_start,
    case when v_start is null then 'done' else 'active' end, 'manual', (select auth.uid()),
    case when v_start is null then now() end, case when v_start is null then 'Nothing after the trigger' end
  from public.crm_contacts c
  where c.id = any (p_contacts) and c.workspace_id = v_ws
    and not exists (select 1 from public.automation_enrollments e where e.automation_id = p_automation and e.contact_id = c.id and e.status = 'active');
  get diagnostics n = row_count;
  if n > 0 then perform private.automation_ping(); end if;
  return n;
end $$;

-- Take someone out of an automation.
create function public.automation_exit(p_enrollment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  select workspace_id into v_ws from public.automation_enrollments where id = p_enrollment;
  if not found or v_ws is null or not private.can_edit_automation(v_ws) then raise exception 'You can''t change this automation.' using errcode = '42501'; end if;
  update public.automation_enrollments set status = 'exited', exited_at = now(), updated_at = now(),
    exit_reason = 'Removed by ' || coalesce((select full_name from public.profiles where id = (select auth.uid())), 'a teammate')
  where id = p_enrollment and status = 'active';
end $$;
revoke execute on function public.automation_enroll(uuid, uuid[]), public.automation_exit(uuid) from public, anon;
grant execute on function public.automation_enroll(uuid, uuid[]), public.automation_exit(uuid) to authenticated;
