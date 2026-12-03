-- Live Agents: transfer a caller to a person in the business's playbook.
--
-- The business saves a phone number per person. Only its owners and admins
-- can read numbers; an agent only learns which people can take a transfer.
-- The agent starts a transfer through a function that checks they are on that
-- call now. Twilio then rings the person, who presses 1 to take the call.

alter table public.live_agent_call_sessions add column answered_at timestamptz;

create table public.live_agent_playbook_numbers (
  workspace_id uuid not null references public.workspaces on delete cascade,
  person_id text not null check (char_length(person_id) between 1 and 40),
  number text not null check (number ~ '^\+1[2-9]\d{2}[2-9]\d{6}$' and number !~ '^\+1(900|976)'),
  primary key (workspace_id, person_id)
);
revoke all on public.live_agent_playbook_numbers from anon, authenticated;
grant select, insert, delete on public.live_agent_playbook_numbers to authenticated;
grant update (number) on public.live_agent_playbook_numbers to authenticated;
grant select, insert, update, delete on public.live_agent_playbook_numbers to service_role;
alter table public.live_agent_playbook_numbers enable row level security;
create policy live_agent_playbook_numbers_select on public.live_agent_playbook_numbers for select to authenticated
  using ((select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[])));
create policy live_agent_playbook_numbers_insert on public.live_agent_playbook_numbers for insert to authenticated
  with check ((select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[])));
create policy live_agent_playbook_numbers_update on public.live_agent_playbook_numbers for update to authenticated
  using ((select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[])))
  with check ((select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[])));
create policy live_agent_playbook_numbers_delete on public.live_agent_playbook_numbers for delete to authenticated
  using ((select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[])));

create table public.live_agent_transfers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.live_agent_call_sessions on delete cascade,
  agent_id uuid not null references public.live_agents on delete cascade,
  workspace_id uuid not null references public.workspaces on delete cascade,
  redial_call_id uuid not null references public.redial_calls on delete cascade,
  person_id text not null,
  person_name text not null,
  note text not null default '' check (char_length(note) <= 200),
  status text not null default 'starting' check (status in ('starting', 'ringing', 'accepted', 'completed', 'no_answer')),
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index live_agent_transfers_session_idx on public.live_agent_transfers (session_id);
create index live_agent_transfers_agent_idx on public.live_agent_transfers (agent_id);
create index live_agent_transfers_workspace_idx on public.live_agent_transfers (workspace_id, created_at desc);
create index live_agent_transfers_call_idx on public.live_agent_transfers (redial_call_id);
revoke all on public.live_agent_transfers from anon, authenticated;
grant select on public.live_agent_transfers to authenticated;
grant select, insert, update, delete on public.live_agent_transfers to service_role;
alter table public.live_agent_transfers enable row level security;
create policy live_agent_transfers_select on public.live_agent_transfers for select to authenticated
  using (exists (select 1 from public.live_agents a where a.id = agent_id and a.user_id = (select auth.uid()))
      or (select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[])));

-- Who can take a transfer (ids only), for the business and its booked agents.
create or replace function public.live_agent_transfer_people(ws uuid)
returns setof text
language sql stable security definer set search_path = '' as $$
  select n.person_id from public.live_agent_playbook_numbers n
  where n.workspace_id = ws
    and (private.live_agent_works_for(ws) or private.has_role(ws, array['owner', 'admin']::public.workspace_role[]));
$$;
revoke execute on function public.live_agent_transfer_people(uuid) from public, anon;
grant execute on function public.live_agent_transfer_people(uuid) to authenticated;

-- Starts a transfer of the call the signed-in agent is on now. Returns the
-- transfer and the caller's call id; the server then moves the call.
create or replace function public.live_agent_transfer_start(session uuid, person text, note text)
returns table (transfer_id uuid, call_sid text)
language plpgsql security definer set search_path = '' as $$
declare
  s public.live_agent_call_sessions;
  v_person jsonb;
  v_sid text;
  v_id uuid;
begin
  select x.* into s from public.live_agent_call_sessions x
    join public.live_agents a on a.id = x.agent_id
    join public.live_agent_engagements e on e.id = x.engagement_id
    join public.live_agent_threads t on t.id = e.thread_id
  where x.id = session and a.user_id = (select auth.uid()) and a.status in ('live', 'paused')
    and e.status = 'active' and t.blocked_by is null and private.is_active_user()
  for update of x;
  if s.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if s.answered_at is null or s.ended_at is not null or s.answered_at < now() - interval '6 hours' then
    raise exception 'You''re not on that call any more.' using errcode = '22023';
  end if;
  select p into v_person from public.live_agent_playbooks b, jsonb_array_elements(b.people) p
    where b.workspace_id = s.workspace_id and p ->> 'id' = person limit 1;
  if v_person is null or not exists (select 1 from public.live_agent_playbook_numbers n where n.workspace_id = s.workspace_id and n.person_id = person) then
    raise exception 'That person can''t take transfers.' using errcode = '22023';
  end if;
  if v_person ->> 'status' = 'away' then raise exception 'They''re away right now.' using errcode = '22023'; end if;
  if exists (select 1 from public.live_agent_transfers x where x.session_id = s.id and x.created_at > now() - interval '30 seconds') then
    raise exception 'A transfer is already starting.' using errcode = '22023';
  end if;
  select c.twilio_sid into v_sid from public.redial_calls c where c.id = s.redial_call_id;
  if v_sid is null then raise exception 'That call can''t be transferred.' using errcode = '22023'; end if;
  insert into public.live_agent_transfers (session_id, agent_id, workspace_id, redial_call_id, person_id, person_name, note)
  values (s.id, s.agent_id, s.workspace_id, s.redial_call_id, person, left(coalesce(v_person ->> 'name', 'your team'), 60), left(trim(coalesce(note, '')), 200))
  returning id into v_id;
  return query select v_id, v_sid;
end $$;
revoke execute on function public.live_agent_transfer_start(uuid, text, text) from public, anon;
grant execute on function public.live_agent_transfer_start(uuid, text, text) to authenticated;
