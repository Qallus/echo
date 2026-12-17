-- Pausing a phone call automation takes its call tree off its lines and AI
-- Voice Agents (they treat a tree with no published version as not live:
-- lines answer with their usual screening, agents stop dialing). The
-- published version is set aside and comes back when it runs again. Calls
-- already in progress keep their version. This covers every way an
-- automation is paused: by its editors, and by Redial staff turning it off.

alter table public.call_flows
  add column paused_version_id uuid references public.call_flow_versions (id) on delete set null;

-- Runs after an update RLS has already allowed (editors of the automation,
-- or a staff function), so it needs no auth check of its own.
create function private.automation_call_pause() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'paused' then
    update public.call_flows
       set paused_version_id = published_version_id, published_version_id = null
     where automation_id = new.id and published_version_id is not null;
  elsif new.status = 'live' then
    -- A publish while paused has already set a new version: keep it.
    update public.call_flows
       set published_version_id = coalesce(published_version_id, paused_version_id), paused_version_id = null
     where automation_id = new.id and paused_version_id is not null;
  end if;
  return null;
end $$;
revoke execute on function private.automation_call_pause() from public, anon, authenticated;

create trigger automations_call_pause after update of status on public.automations
  for each row when (old.status is distinct from new.status)
  execute function private.automation_call_pause();
