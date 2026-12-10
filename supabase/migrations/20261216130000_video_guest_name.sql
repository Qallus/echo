-- Video step 3b: invited guests get their own link (participant id + key),
-- already let in, so they skip the waiting room. On the join screen they may
-- type how their name should show; this sets it on their own row only.

create or replace function public.video_guest_set_name(p_code text, p_participant uuid, p_key text, p_name text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  nm text := left(trim(coalesce(p_name, '')), 120);
  n int;
begin
  if nm = '' then return false; end if;
  update public.video_participants g set name = nm
  from public.video_meetings v
  where g.id = p_participant and g.meeting_id = v.id and g.role = 'guest'
    and v.join_code = lower(trim(p_code)) and v.status in ('scheduled', 'live')
    and g.denied_at is null
    and g.guest_key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'utf8')), 'hex');
  get diagnostics n = row_count;
  return n = 1;
end;
$$;

revoke all on function public.video_guest_set_name(text, uuid, text, text) from public;
grant execute on function public.video_guest_set_name(text, uuid, text, text) to anon, authenticated;
