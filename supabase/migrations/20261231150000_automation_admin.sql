-- Automations step 7b (docs/AUTOMATIONS_CANVAS_PLAN.md): Insights, and the
-- cross-workspace view where staff can turn an automation off for abuse.
--
-- * automations.disabled_*: set only by automation_admin_disable(). While set,
--   the automation can't go live (publish, resume or rollback all hit the
--   touch trigger), so the workspace can't switch it back on.
-- * automation_insights(): counts for one automation, as the signed-in person
--   (security invoker, so RLS decides what they can read).
-- * automation_admin_list / _get / _disable / _enable: staff only
--   (workspaces.view to look, workspaces.manage to change), every change
--   written to admin_audit_log.

alter table public.automations
  add column disabled_at timestamptz,
  add column disabled_reason text check (char_length(disabled_reason) <= 300),
  add column disabled_by uuid references auth.users (id) on delete set null;
create index automations_disabled_by_idx on public.automations (disabled_by);
create index automation_steps_automation_time_idx on public.automation_steps (automation_id, created_at desc);

create or replace function private.automation_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.draft is distinct from old.draft then
    new.draft_rev := old.draft_rev + 1;
    new.draft_updated_at := now();
    new.draft_updated_by := (select auth.uid());
  end if;
  if new.status <> 'draft' and new.published_version_id is null then
    raise exception 'Publish the automation first.' using errcode = '22023';
  end if;
  if new.status = 'live' and new.disabled_at is not null then
    raise exception 'Redial turned this automation off (%). Contact support to have it reviewed.', coalesce(new.disabled_reason, 'no reason given') using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function private.automation_touch() from public, anon, authenticated;

-- Counts for one automation over the last p_days (people who entered in that
-- time, and steps run in that time), plus where active people are right now.
create function public.automation_insights(p_automation uuid, p_days integer default 30) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with e as (
    select status, node, entered_at, exit_reason from public.automation_enrollments
    where automation_id = p_automation and entered_at >= now() - make_interval(days => least(greatest(p_days, 1), 365))
  ), s as (
    select node, type, status from public.automation_steps
    where automation_id = p_automation and created_at >= now() - make_interval(days => least(greatest(p_days, 1), 365))
  )
  select jsonb_build_object(
    'entered', (select count(*) from e),
    'active', (select count(*) from e where status = 'active'),
    'done', (select count(*) from e where status = 'done'),
    'exited', (select count(*) from e where status = 'exited'),
    'failed', (select count(*) from e where status = 'failed'),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'n', n) order by d), '[]'::jsonb)
              from (select (entered_at at time zone 'utc')::date d, count(*) n from e group by 1) x),
    'nodes', (select coalesce(jsonb_agg(jsonb_build_object('node', node, 'type', type, 'done', done, 'skipped', skipped, 'failed', failed)), '[]'::jsonb)
              from (select node, type, count(*) filter (where status = 'done') done, count(*) filter (where status = 'skipped') skipped,
                           count(*) filter (where status = 'failed') failed
                    from s where status <> 'waiting' group by node, type) x),
    'here', (select coalesce(jsonb_object_agg(node, n), '{}'::jsonb)
             from (select node, count(*) n from public.automation_enrollments
                   where automation_id = p_automation and status = 'active' and node is not null group by node) x),
    'reasons', (select coalesce(jsonb_agg(jsonb_build_object('reason', exit_reason, 'status', status, 'n', n) order by n desc), '[]'::jsonb)
                from (select exit_reason, status, count(*) n from e where status in ('failed', 'exited') and exit_reason is not null
                      group by 1, 2 order by 3 desc limit 6) x)
  );
$$;
revoke execute on function public.automation_insights(uuid, integer) from public, anon;
grant execute on function public.automation_insights(uuid, integer) to authenticated;

-- Every automation on Redial (staff ones too), newest activity first, with
-- 30-day counts. Staff with workspaces.view.
create function public.automation_admin_list(p_days integer default 30)
returns table (
  id uuid, name text, workspace_id uuid, workspace_name text, owner_id uuid, owner_email text, owner_name text,
  status text, disabled_at timestamptz, disabled_reason text, published_version integer, updated_at timestamptz,
  entered bigint, active bigint, failed bigint, sent bigint, step_failures bigint, last_run timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare v_since timestamptz := now() - make_interval(days => least(greatest(p_days, 1), 365));
begin
  if not private.staff_can('workspaces.view') then raise exception 'Not allowed.' using errcode = '42501'; end if;
  return query
  select a.id, a.name, a.workspace_id, w.name, a.owner_id, u.email::text, nullif(trim(p.full_name), ''),
         a.status, a.disabled_at, a.disabled_reason, v.version, a.updated_at,
         coalesce(en.entered, 0), coalesce(en.active, 0), coalesce(en.failed, 0),
         coalesce(st.sent, 0), coalesce(st.failures, 0), st.last_run
  from public.automations a
  left join public.workspaces w on w.id = a.workspace_id
  left join auth.users u on u.id = a.owner_id
  left join public.profiles p on p.id = a.owner_id
  left join public.automation_versions v on v.id = a.published_version_id
  left join lateral (
    select count(*) filter (where x.entered_at >= v_since) entered, count(*) filter (where x.status = 'active') active,
           count(*) filter (where x.status = 'failed' and x.entered_at >= v_since) failed
    from public.automation_enrollments x where x.automation_id = a.id
  ) en on true
  left join lateral (
    select count(*) filter (where s.status = 'done' and s.type in ('send_sms', 'send_email', 'booking_link', 'sms_team', 'email_team')) sent,
           count(*) filter (where s.status = 'failed') failures, max(s.created_at) last_run
    from public.automation_steps s where s.automation_id = a.id and s.created_at >= v_since
  ) st on true
  order by coalesce(st.last_run, a.updated_at) desc
  limit 1000;
end $$;

-- One automation for review: the live definition, the draft and recent failures.
create function public.automation_admin_get(p_automation uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not private.staff_can('workspaces.view') then raise exception 'Not allowed.' using errcode = '42501'; end if;
  select jsonb_build_object(
    'id', a.id, 'name', a.name, 'status', a.status, 'workspace_id', a.workspace_id, 'workspace_name', w.name,
    'owner_email', u.email, 'disabled_at', a.disabled_at, 'disabled_reason', a.disabled_reason,
    'disabled_by', (select coalesce(nullif(trim(dp.full_name), ''), du.email) from auth.users du left join public.profiles dp on dp.id = du.id where du.id = a.disabled_by),
    'version', v.version, 'published_at', v.published_at, 'live', v.definition, 'draft', a.draft,
    'failures', (select coalesce(jsonb_agg(jsonb_build_object('at', f.created_at, 'type', f.type, 'detail', f.detail) order by f.created_at desc), '[]'::jsonb)
                 from (select created_at, type, detail from public.automation_steps where automation_id = a.id and status = 'failed' order by id desc limit 15) f)
  ) into v
  from public.automations a
  left join public.workspaces w on w.id = a.workspace_id
  left join auth.users u on u.id = a.owner_id
  left join public.automation_versions v on v.id = a.published_version_id
  where a.id = p_automation;
  if v is null then raise exception 'That automation doesn''t exist.' using errcode = '22023'; end if;
  return v;
end $$;

-- Turn an automation off for abuse: paused, and it can't be switched back on
-- by its workspace until staff turn it back on. People in it stay where they
-- are (paused automations don't move anyone).
create function public.automation_admin_disable(p_automation uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_reason text := nullif(left(trim(coalesce(p_reason, '')), 300), '');
begin
  if not private.staff_can('workspaces.manage') then raise exception 'Not allowed.' using errcode = '42501'; end if;
  if v_reason is null then raise exception 'Say why it''s being turned off.' using errcode = '22023'; end if;
  update public.automations
  set disabled_at = now(), disabled_reason = v_reason, disabled_by = (select auth.uid()),
      status = case when status = 'live' then 'paused' else status end
  where id = p_automation;
  if not found then raise exception 'That automation doesn''t exist.' using errcode = '22023'; end if;
  insert into public.admin_audit_log (actor, action, target_type, target_id, detail)
  values ((select auth.uid()), 'automation.disable', 'automation', p_automation::text, jsonb_build_object('reason', v_reason));
end $$;

-- Lift it. It stays paused: its owner resumes it when they're ready.
create function public.automation_admin_enable(p_automation uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.staff_can('workspaces.manage') then raise exception 'Not allowed.' using errcode = '42501'; end if;
  update public.automations set disabled_at = null, disabled_reason = null, disabled_by = null
  where id = p_automation and disabled_at is not null;
  if not found then raise exception 'That automation isn''t turned off.' using errcode = '22023'; end if;
  insert into public.admin_audit_log (actor, action, target_type, target_id, detail)
  values ((select auth.uid()), 'automation.enable', 'automation', p_automation::text, '{}'::jsonb);
end $$;

revoke execute on function public.automation_admin_list(integer), public.automation_admin_get(uuid),
  public.automation_admin_disable(uuid, text), public.automation_admin_enable(uuid) from public, anon;
grant execute on function public.automation_admin_list(integer), public.automation_admin_get(uuid),
  public.automation_admin_disable(uuid, text), public.automation_admin_enable(uuid) to authenticated;
