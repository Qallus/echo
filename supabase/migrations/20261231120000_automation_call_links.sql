-- Automations Step 4b: Call Trees and automations, both ways.
--  * A Call Tree's "Start automation" block starts the caller on one of the
--    tree owner's live automations (a call_tree event the engine turns into
--    an enrollment; an unknown caller becomes a lead).
--  * An automation's "Next call goes to a Call Tree" block saves a one-time
--    route: the contact's next call to the tree owner's lines is answered by
--    that tree instead of the line's own (call_tree_next).
--  * "Call me, then connect" calls are ordinary outbound redial_calls rows,
--    so no new tables: their end is the call_ended event from Step 4.

alter table public.automation_events drop constraint if exists automation_events_kind_check;
alter table public.automation_events add constraint automation_events_kind_check check (kind in (
  'lead_created', 'tag_added', 'tag_removed', 'lead_status', 'deal_added', 'deal_stage',
  'text_received', 'email_received', 'email_opened', 'email_clicked', 'booking_created', 'call_answered', 'form_submitted',
  'call_missed', 'call_ended', 'voicemail', 'ai_outcome', 'recording_ready', 'meeting_ended', 'call_tree'));

-- One-time routes: the next call from `phone` to any of `owner_id`'s lines goes to `flow_id`.
create table public.call_tree_next (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  flow_id uuid not null references public.call_flows (id) on delete cascade,
  automation_id uuid references public.automations (id) on delete set null,
  contact_id uuid references public.crm_contacts (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index call_tree_next_lookup on public.call_tree_next (owner_id, phone, expires_at) where used_at is null;
alter table public.call_tree_next enable row level security;
grant select, insert, update, delete on public.call_tree_next to service_role;
-- No user policies: the automations engine writes it and the inbound call route reads it (service role).

-- A Call Tree's "Start automation" block (service role, from the call webhook).
-- The tree's owner must be a member of the automation's workspace, and it must be live.
create function public.automation_from_call_tree(p_automation uuid, p_owner uuid, p_from text, p_call uuid, p_line uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid;
  v_status text;
begin
  select a.workspace_id, a.status into v_ws, v_status from public.automations a where a.id = p_automation;
  if v_ws is null then return 'missing'; end if;
  if v_status <> 'live' then return 'not_live'; end if;
  if not exists (select 1 from public.workspace_members m where m.workspace_id = v_ws and m.user_id = p_owner) then return 'not_member'; end if;
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  values (v_ws, 'call_tree', private.contact_for_phone(v_ws, p_from),
    jsonb_build_object('automation_id', p_automation, 'from', p_from, 'direction', 'inbound', 'call_id', p_call, 'line_id', p_line));
  perform private.automation_ping();
  return 'started';
end $$;
revoke all on function public.automation_from_call_tree(uuid, uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.automation_from_call_tree(uuid, uuid, text, uuid, uuid) to service_role;
