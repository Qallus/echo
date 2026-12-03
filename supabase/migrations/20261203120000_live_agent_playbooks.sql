-- Live Agents: each business's playbook, shown on the Agent Desk during its
-- calls. One per workspace: call steps (what to say, a tip), the people with
-- their extensions, and products and services. No phone numbers are kept here.
--
-- Owners and admins write it. A Live Agent reads it only while they have an
-- accepted or paid booking with that business and neither side blocked the
-- conversation.

create table public.live_agent_playbooks (
  workspace_id uuid primary key references public.workspaces on delete cascade,
  steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 12),
  people jsonb not null default '[]' check (jsonb_typeof(people) = 'array' and jsonb_array_length(people) <= 50),
  products jsonb not null default '[]' check (jsonb_typeof(products) = 'array' and jsonb_array_length(products) <= 100),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users on delete set null,
  check (octet_length(steps::text) + octet_length(people::text) + octet_length(products::text) <= 120000)
);
create index live_agent_playbooks_updated_by_idx on public.live_agent_playbooks (updated_by);
create trigger live_agent_playbooks_updated before update on public.live_agent_playbooks
  for each row execute function public.set_updated_at();

create or replace function private.live_agent_works_for(ws uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and exists (
    select 1 from public.live_agent_engagements e
    join public.live_agents a on a.id = e.agent_id
    join public.live_agent_threads t on t.id = e.thread_id
    where e.workspace_id = ws and e.status in ('accepted', 'active')
      and a.user_id = (select auth.uid()) and a.status in ('live', 'paused') and t.blocked_by is null);
$$;
revoke execute on function private.live_agent_works_for(uuid) from public, anon;
grant execute on function private.live_agent_works_for(uuid) to authenticated;

revoke all on public.live_agent_playbooks from anon, authenticated;
grant select on public.live_agent_playbooks to authenticated;
grant insert (workspace_id, steps, people, products) on public.live_agent_playbooks to authenticated;
grant update (steps, people, products) on public.live_agent_playbooks to authenticated;
grant select, insert, update, delete on public.live_agent_playbooks to service_role;
alter table public.live_agent_playbooks enable row level security;

create policy live_agent_playbooks_select on public.live_agent_playbooks for select to authenticated
  using ((select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[]))
      or (select private.live_agent_works_for(workspace_id)));
create policy live_agent_playbooks_insert on public.live_agent_playbooks for insert to authenticated
  with check ((select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[])));
create policy live_agent_playbooks_update on public.live_agent_playbooks for update to authenticated
  using ((select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[])))
  with check ((select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[])));
