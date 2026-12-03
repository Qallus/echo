-- What each Redial call costs Redial, for staff only (Admin -> Redial -> Costs).
-- The phone, recording and voice-AI items are worked out after the call ends
-- (fillCallCosts, in the comms cron). Transcript, summary and Ask AI costs are
-- ai_usage rows linked to the call or its recording.

create table public.redial_call_costs (
  call_id uuid primary key references public.redial_calls (id) on delete cascade,
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array'),
  cents numeric(12, 4) not null default 0 check (cents >= 0),
  created_at timestamptz not null default now()
);
revoke all on public.redial_call_costs from anon, authenticated;
grant select on public.redial_call_costs to authenticated;
grant select, insert, update, delete on public.redial_call_costs to service_role;
alter table public.redial_call_costs enable row level security;
create policy "redial_call_costs_select" on public.redial_call_costs for select to authenticated
  using ((select private.staff_can('billing.view')));

-- Link AI usage to what it was for.
alter table public.ai_usage
  add column recording_id uuid references public.recordings (id) on delete set null,
  add column call_id uuid references public.redial_calls (id) on delete set null;
create index ai_usage_recording_idx on public.ai_usage (recording_id) where recording_id is not null;
create index ai_usage_call_idx on public.ai_usage (call_id) where call_id is not null;
grant insert (recording_id) on public.ai_usage to authenticated;
alter policy "ai_usage_insert" on public.ai_usage
  with check (user_id = (select auth.uid()) and (workspace_id is null or private.is_member(workspace_id))
    and (recording_id is null or private.can_access_recording(recording_id)));

-- Work done by the server with nobody signed in (a phone call's transcript
-- and summary) had no user, so its row was refused and the cost was lost.
-- It now belongs to the call's or recording's owner.
create function private.ai_usage_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null and (select auth.uid()) is null then
    select c.owner_id into new.user_id from public.redial_calls c where c.id = new.call_id;
    if new.user_id is null then
      select r.created_by into new.user_id from public.recordings r where r.id = new.recording_id;
    end if;
  end if;
  return new;
end $$;
revoke execute on function private.ai_usage_owner() from public, anon, authenticated;
create trigger ai_usage_owner before insert on public.ai_usage for each row execute function private.ai_usage_owner();

-- Rates (platform_settings "call_rates"): staff read, billing.manage writes.
create policy "settings_insert_call_rates" on public.platform_settings for insert to authenticated
  with check (key = 'call_rates' and (select private.staff_can('billing.manage')));
create policy "settings_update_call_rates" on public.platform_settings for update to authenticated
  using (key = 'call_rates' and (select private.staff_can('billing.manage')))
  with check (key = 'call_rates' and (select private.staff_can('billing.manage')));

-- Each call and its costs. No call content, and the other person's number
-- only on your own calls.
create function public.admin_call_costs(p_days int default 30, p_call uuid default null)
returns table (id uuid, started_at timestamptz, direction text, status text, duration_seconds int, ai_seconds int,
  line_label text, owner_email text, other_number text, ended boolean, items jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.staff_can('billing.view') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
  select c.id, c.started_at, c.direction, c.status, c.duration_seconds, c.ai_seconds, l.label, u.email::text,
    case when c.owner_id = (select auth.uid()) then case when c.direction = 'outbound' then c.to_number else c.from_number end end,
    k.call_id is not null,
    coalesce(k.items, '[]'::jsonb) || coalesce((
      select jsonb_agg(jsonb_build_object('group', 'ai',
        'label', case when a.feature = 'transcription' then 'Transcript' when a.feature = 'chat' then 'Ask AI' when a.feature = 'mirror' then 'Mirror suggestions'
          when a.call_id is not null and a.feature = 'summary' then 'Fraud check' else 'Summary and action items' end,
        'detail', a.n || case when a.n = 1 then ' request' else ' requests' end || ' · ' || a.model,
        'cents', a.cents, 'source', case when a.unpriced > 0 then 'unpriced' else 'estimate' end))
      from (
        select x.feature, x.call_id, coalesce(x.model, x.provider) as model, count(*) as n,
          sum(case when x.key_source = 'echo' then coalesce(x.cost_cents, 0) else 0 end) as cents,
          count(*) filter (where x.key_source = 'echo' and x.cost_cents is null and x.ok) as unpriced
        from public.ai_usage x
        where x.ok and (x.call_id = c.id or (c.recording_id is not null and x.recording_id = c.recording_id))
        group by 1, 2, 3) a), '[]'::jsonb)
  from public.redial_calls c
  join public.redial_lines l on l.id = c.line_id
  left join auth.users u on u.id = c.owner_id
  left join public.redial_call_costs k on k.call_id = c.id
  where case when p_call is not null then c.id = p_call
    else c.started_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365)) end
  order by c.started_at desc limit 1000;
end $$;
revoke execute on function public.admin_call_costs(int, uuid) from public, anon;
grant execute on function public.admin_call_costs(int, uuid) to authenticated;
