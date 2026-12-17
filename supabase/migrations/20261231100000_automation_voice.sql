-- Automations Step 4: call, AI Voice Agent, recording and video meeting events.
--  * Calls on a customer's Redial line (not AI agent calls) become events in
--    the workspaces of the line's owner and the people it's shared with:
--    call_missed and voicemail (incoming), call_ended (with its direction,
--    status and length) and call_answered (an answered call ended).
--  * An AI Voice Agent call that's finished with someone becomes ai_outcome
--    (and booking_created when the agent booked them).
--  * A recording summary for a contact becomes recording_ready; a video
--    meeting with a contact that ends becomes meeting_ended.
--  * People an automation hands to an AI Voice Agent are marked
--    added_via = 'automation'; an opt-out from an automation is source 'automation'.

alter table public.automation_events drop constraint if exists automation_events_kind_check;
alter table public.automation_events add constraint automation_events_kind_check check (kind in (
  'lead_created', 'tag_added', 'tag_removed', 'lead_status', 'deal_added', 'deal_stage',
  'text_received', 'email_received', 'email_opened', 'email_clicked', 'booking_created', 'call_answered', 'form_submitted',
  'call_missed', 'call_ended', 'voicemail', 'ai_outcome', 'recording_ready', 'meeting_ended'));

alter table public.outbound_targets drop constraint if exists outbound_targets_added_via_check;
alter table public.outbound_targets add constraint outbound_targets_added_via_check
  check (added_via is null or added_via in ('crm', 'import', 'paste', 'single', 'automation'));

alter table public.call_do_not_call drop constraint if exists call_do_not_call_source_check;
alter table public.call_do_not_call add constraint call_do_not_call_source_check
  check (source in ('spoken_on_call', 'keypress', 'manual', 'text_stop', 'automation'));

-- Workspaces whose people can see a line's calls (its owner, and anyone it's shared with).
create function private.line_workspaces(p_line uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct m.workspace_id from public.workspace_members m
  where m.user_id in (
    select l.owner_id from public.redial_lines l where l.id = p_line
    union
    select g.user_id from public.redial_line_grants g where g.line_id = p_line
  );
$$;
revoke execute on function private.line_workspaces(uuid) from public, anon, authenticated;

-- Calls on Redial lines.
create function private.automation_call_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_any boolean := false;
  v_ws uuid;
  v_inbound boolean := coalesce(new.direction, 'inbound') = 'inbound';
  v_them text := case when coalesce(new.direction, 'inbound') = 'inbound' then new.from_number else new.to_number end;
  v_kinds text[] := '{}';
  v_kind text;
  v_data jsonb;
begin
  if new.line_id is null or new.campaign_id is not null then return null; end if;
  if v_inbound and new.status = 'missed' and (tg_op = 'INSERT' or old.status is distinct from 'missed') then v_kinds := v_kinds || 'call_missed'; end if;
  if v_inbound and new.status = 'message' and (tg_op = 'INSERT' or old.status is distinct from 'message') then v_kinds := v_kinds || 'voicemail'; end if;
  if new.ended_at is not null and (tg_op = 'INSERT' or old.ended_at is null) then
    v_kinds := v_kinds || 'call_ended';
    if new.status in ('connected', 'forwarded', 'completed') and coalesce(new.duration_seconds, 0) > 0 then v_kinds := v_kinds || 'call_answered'; end if;
  end if;
  if cardinality(v_kinds) = 0 then return null; end if;

  v_data := jsonb_build_object('call_id', new.id, 'line_id', new.line_id, 'direction', coalesce(new.direction, 'inbound'), 'status', new.status,
    'from', v_them, 'seconds', coalesce(new.duration_seconds, 0), 'caller_name', left(coalesce(new.caller_name, ''), 120));
  for v_ws in select * from private.line_workspaces(new.line_id) loop
    if private.automations_live(v_ws) then
      foreach v_kind in array v_kinds loop
        insert into public.automation_events (workspace_id, kind, contact_id, data)
        values (v_ws, v_kind, private.contact_for_phone(v_ws, v_them), v_data);
      end loop;
      v_any := true;
    end if;
  end loop;
  if v_any then perform private.automation_ping(); end if;
  return null;
exception when others then
  raise warning 'automation_call_event: %', sqlerrm;
  return null;
end $$;
revoke execute on function private.automation_call_event() from public, anon, authenticated;

create trigger redial_calls_automation after insert or update of status, ended_at on public.redial_calls
  for each row execute function private.automation_call_event();

-- AI Voice Agent calls: once someone is finished with (done, skipped, failed, canceled).
create function private.automation_ai_outcome() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid;
  v_data jsonb;
begin
  select c.workspace_id into v_ws from public.outbound_campaigns c where c.id = new.campaign_id;
  if v_ws is null or not private.automations_live(v_ws) then return null; end if;
  v_data := jsonb_build_object('campaign_id', new.campaign_id, 'target_id', new.id, 'outcome', new.outcome, 'status', new.status, 'reason', left(coalesce(new.skip_reason, ''), 200));
  insert into public.automation_events (workspace_id, kind, contact_id, data) values (v_ws, 'ai_outcome', new.contact_id, v_data);
  if new.outcome in ('booked', 'rescheduled') then
    insert into public.automation_events (workspace_id, kind, contact_id, data) values (v_ws, 'booking_created', new.contact_id, v_data);
  end if;
  perform private.automation_ping();
  return null;
exception when others then
  raise warning 'automation_ai_outcome: %', sqlerrm;
  return null;
end $$;
revoke execute on function private.automation_ai_outcome() from public, anon, authenticated;

create trigger outbound_targets_automation after update of status on public.outbound_targets
  for each row when (new.status in ('done', 'skipped', 'failed', 'canceled') and old.status is distinct from new.status)
  execute function private.automation_ai_outcome();

-- Recording summaries: for the contact the recording is about (attached to them,
-- a video meeting with them, an activity on their timeline, or a call with their number).
create function private.automation_recording_ready() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_contact uuid;
  v_call record;
begin
  if new.deleted_at is not null or not private.automations_live(new.workspace_id) then return null; end if;
  select a.target_id into v_contact from public.recording_attachments a
    join public.crm_contacts c on c.id = a.target_id and c.workspace_id = new.workspace_id
    where a.recording_id = new.id and a.target_type = 'contact' order by a.created_at limit 1;
  if v_contact is null then
    select m.contact_id into v_contact from public.video_meetings m
      where m.recording_id = new.id and m.workspace_id = new.workspace_id and m.contact_id is not null limit 1;
  end if;
  if v_contact is null then
    select a.contact_id into v_contact from public.crm_activities a
      where a.recording_id = new.id and a.workspace_id = new.workspace_id and a.contact_id is not null limit 1;
  end if;
  if v_contact is null then
    select direction, from_number, to_number into v_call from public.redial_calls where recording_id = new.id limit 1;
    if found then
      v_contact := private.contact_for_phone(new.workspace_id, case when coalesce(v_call.direction, 'inbound') = 'inbound' then v_call.from_number else v_call.to_number end);
    end if;
  end if;
  if v_contact is null then return null; end if;
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  values (new.workspace_id, 'recording_ready', v_contact, jsonb_build_object('recording_id', new.id));
  perform private.automation_ping();
  return null;
exception when others then
  raise warning 'automation_recording_ready: %', sqlerrm;
  return null;
end $$;
revoke execute on function private.automation_recording_ready() from public, anon, authenticated;

create trigger recordings_automation after update of status on public.recordings
  for each row when (new.status = 'generated' and old.status is distinct from new.status)
  execute function private.automation_recording_ready();

-- Video meetings with a contact that end (the host ends it, or it's ended when empty).
create function private.automation_meeting_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.automations_live(new.workspace_id) then return null; end if;
  insert into public.automation_events (workspace_id, kind, contact_id, deal_id, data)
  values (new.workspace_id, 'meeting_ended', new.contact_id, new.deal_id, jsonb_build_object('meeting_id', new.id));
  perform private.automation_ping();
  return null;
exception when others then
  raise warning 'automation_meeting_ended: %', sqlerrm;
  return null;
end $$;
revoke execute on function private.automation_meeting_ended() from public, anon, authenticated;

create trigger video_meetings_automation after update of status on public.video_meetings
  for each row when (new.status = 'ended' and old.status is distinct from new.status and new.contact_id is not null)
  execute function private.automation_meeting_ended();
