-- Fix for 20261231100000: appending to the kinds array needs array_append (an
-- untyped literal after || is read as an array, which failed and was swallowed).
create or replace function private.automation_call_event() returns trigger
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
  if v_inbound and new.status = 'missed' and (tg_op = 'INSERT' or old.status is distinct from 'missed') then v_kinds := array_append(v_kinds, 'call_missed'); end if;
  if v_inbound and new.status = 'message' and (tg_op = 'INSERT' or old.status is distinct from 'message') then v_kinds := array_append(v_kinds, 'voicemail'); end if;
  if new.ended_at is not null and (tg_op = 'INSERT' or old.ended_at is null) then
    v_kinds := array_append(v_kinds, 'call_ended');
    if new.status in ('connected', 'forwarded', 'completed') and coalesce(new.duration_seconds, 0) > 0 then v_kinds := array_append(v_kinds, 'call_answered'); end if;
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
