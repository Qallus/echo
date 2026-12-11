-- Homepage demo call, step two: Ara calls the verified number once.
-- demo_call_dial moves a freshly verified request to "calling" exactly once
-- and returns who to call; demo_call_dialed saves the Twilio SID, and
-- demo_call_undial puts it back if Twilio refused
-- the call, so a failure on our side doesn't use up the visitor's one call.
-- Everything after that (answer, transcript, end) is written by signed
-- webhooks (Twilio, the voice gateway) with the service role.

create function public.demo_call_dial(demo uuid)
returns table (first_name text, phone text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  update public.demo_calls d set status = 'calling', called_at = now()
  where d.id = demo and d.status = 'verified' and d.verified_at > now() - interval '15 minutes'
  returning d.first_name, d.phone;
end $$;
revoke execute on function public.demo_call_dial(uuid) from public;
grant execute on function public.demo_call_dial(uuid) to anon, authenticated;

create function public.demo_call_undial(demo uuid) returns void
language sql security definer set search_path = '' as $$
  update public.demo_calls set status = 'verified', called_at = null
  where id = demo and status = 'calling' and call_sid is null and called_at > now() - interval '2 minutes';
$$;
revoke execute on function public.demo_call_undial(uuid) from public;
grant execute on function public.demo_call_undial(uuid) to anon, authenticated;

-- The Twilio call SID, saved once right after the call is placed (after
-- that the request can no longer be undialed).
create function public.demo_call_dialed(demo uuid, sid text) returns void
language sql security definer set search_path = '' as $$
  update public.demo_calls set call_sid = sid
  where id = demo and status = 'calling' and call_sid is null and sid ~ '^CA[0-9a-f]{32}$';
$$;
revoke execute on function public.demo_call_dialed(uuid, text) from public;
grant execute on function public.demo_call_dialed(uuid, text) to anon, authenticated;
