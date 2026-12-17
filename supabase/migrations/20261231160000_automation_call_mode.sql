-- Automations step 8a (docs/AUTOMATIONS_CANVAS_PLAN.md): phone call
-- automations. An automation that starts with "Incoming call" or "Outbound
-- call answered" is made of the Call Tree blocks. It runs on calls through a
-- linked call tree that the builder keeps in step with it (its draft on every
-- test call, a new version on every publish), so the call runner, test calls,
-- line answering and AI Voice Agent scripts are the ones in use today.
--
-- call_flows.automation_id: the automation a call tree is made from. Set only
-- when the tree is created, and only by the automation's maker (the tree,
-- like every call tree, belongs to one person). Deleting the automation
-- deletes its tree (any line it answered goes back to its usual screening).

alter table public.call_flows
  add column automation_id uuid unique references public.automations (id) on delete cascade;

create function private.call_flow_automation_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.automation_id is not null and not exists (
    select 1 from public.automations a where a.id = new.automation_id and a.owner_id = (select auth.uid())
  ) then
    raise exception 'Only the automation''s maker can link a call tree to it.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function private.call_flow_automation_check() from public, anon, authenticated;
create trigger call_flows_automation_check before insert on public.call_flows
  for each row when (new.automation_id is not null) execute function private.call_flow_automation_check();
