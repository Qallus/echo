-- Outbound AI calls send their own notification when they end
-- ("Nicole called Dana: Booked"), so the screened-call notification
-- ("Call from ...") is skipped for them.
create or replace function private.redial_call_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  who text := coalesce(nullif(new.caller_name, ''), nullif(new.caller_id_name, ''), new.from_number, 'Unknown caller');
begin
  if new.target_id is not null then
    return null;
  end if;
  if coalesce(new.summary, new.message) is not null and coalesce(old.summary, old.message) is null then
    perform private.notify(new.owner_id, 'redial_call',
      case when new.urgency = 'high' then 'Urgent call from ' else 'Call from ' end || who,
      left(coalesce(new.summary, new.message), 300), '/calls?call=' || new.id, jsonb_build_object('call_id', new.id));
  end if;
  return null;
end $$;
revoke execute on function private.redial_call_notify() from public, anon, authenticated;
