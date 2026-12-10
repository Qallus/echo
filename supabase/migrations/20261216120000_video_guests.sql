-- Video step 3a: guests join with a link (/m/<code>) and wait in a lobby
-- until the host lets them in. Guests have no account, so they never touch
-- the tables: everything goes through the security-definer functions below,
-- each checked by the meeting's join code and, after joining, a guest key
-- that only that browser holds (stored here as a SHA-256 hash).

-- The code in the link, e.g. 3f9-a2c1-7be. Workspace members can read it.
alter table public.video_meetings
  add column join_code text not null unique
  default regexp_replace(substr(md5(gen_random_uuid()::text), 1, 10), '^(.{3})(.{4})(.{3})$', '\1-\2-\3');

alter table public.video_participants
  add column guest_key_hash text,
  add column denied_at timestamptz;
create index video_participants_waiting_idx on public.video_participants (meeting_id) where admitted = false and denied_at is null;

-- What the guest page shows before joining. Null when the code is wrong.
create or replace function public.video_meeting_public(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'title', v.title, 'status', v.status, 'lobby', v.lobby, 'record', v.record,
    'scheduled_start', v.scheduled_start, 'host', coalesce(nullif(p.full_name, ''), 'Your host'))
  from public.video_meetings v left join public.profiles p on p.id = v.host_id
  where v.join_code = lower(trim(p_code));
$$;

-- A guest asks to join. Returns their participant id and a key (shown once).
create or replace function public.video_guest_join(p_code text, p_name text, p_email text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v public.video_meetings;
  k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  nm text := left(trim(coalesce(p_name, '')), 120);
  em text := nullif(left(lower(trim(coalesce(p_email, ''))), 320), '');
  pid uuid;
begin
  select * into v from public.video_meetings where join_code = lower(trim(p_code));
  if v.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if v.status not in ('scheduled', 'live') then return jsonb_build_object('error', 'ended'); end if;
  if nm = '' then return jsonb_build_object('error', 'name'); end if;
  if em is not null and em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('error', 'email'); end if;
  -- A cap on guest requests per meeting, so a leaked link can't flood the lobby.
  if (select count(*) from public.video_participants where meeting_id = v.id and role = 'guest') >= 100 then
    return jsonb_build_object('error', 'full');
  end if;
  insert into public.video_participants (meeting_id, name, email, role, admitted, guest_key_hash)
  values (v.id, nm, em, 'guest', not v.lobby, encode(sha256(convert_to(k, 'utf8')), 'hex'))
  returning id into pid;
  return jsonb_build_object('participant_id', pid, 'key', k, 'admitted', not v.lobby);
end;
$$;

-- Where a guest stands: waiting, admitted, denied or ended. When admitted it
-- also returns what the server needs to sign their room pass, and with
-- p_joining marks them as joined.
create or replace function public.video_guest_check(p_code text, p_participant uuid, p_key text, p_joining boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v public.video_meetings;
  g public.video_participants;
begin
  select * into v from public.video_meetings where join_code = lower(trim(p_code));
  if v.id is null then return jsonb_build_object('status', 'not_found'); end if;
  select * into g from public.video_participants
    where id = p_participant and meeting_id = v.id and role = 'guest'
      and guest_key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'utf8')), 'hex');
  if g.id is null then return jsonb_build_object('status', 'not_found'); end if;
  if v.status not in ('scheduled', 'live') then return jsonb_build_object('status', 'ended'); end if;
  if g.denied_at is not null then return jsonb_build_object('status', 'denied'); end if;
  if not g.admitted then return jsonb_build_object('status', 'waiting'); end if;
  if p_joining then
    update public.video_participants set joined_at = now(), left_at = null where id = g.id;
  end if;
  return jsonb_build_object('status', 'admitted', 'meeting_id', v.id, 'room', v.room_name, 'identity', g.identity, 'name', g.name);
end;
$$;

-- Keeps a chat line a guest sent, with the meeting.
create or replace function public.video_guest_message(p_code text, p_participant uuid, p_key text, p_body text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  r jsonb := public.video_guest_check(p_code, p_participant, p_key, false);
  b text := left(trim(coalesce(p_body, '')), 4000);
begin
  if r->>'status' <> 'admitted' or b = '' then return false; end if;
  insert into public.video_messages (meeting_id, participant_id, name, body)
  values ((r->>'meeting_id')::uuid, p_participant, r->>'name', b);
  return true;
end;
$$;

revoke all on function public.video_meeting_public(text) from public;
revoke all on function public.video_guest_join(text, text, text) from public;
revoke all on function public.video_guest_check(text, uuid, text, boolean) from public;
revoke all on function public.video_guest_message(text, uuid, text, text) from public;
grant execute on function public.video_meeting_public(text) to anon, authenticated;
grant execute on function public.video_guest_join(text, text, text) to anon, authenticated;
grant execute on function public.video_guest_check(text, uuid, text, boolean) to anon, authenticated;
grant execute on function public.video_guest_message(text, uuid, text, text) to anon, authenticated;
