-- Video phone dial-in: each meeting gets an 8-digit PIN. A caller rings the
-- dial-in number (Twilio), enters the PIN, and is put through to the meeting's
-- LiveKit room over SIP. PINs are unique among open meetings only, so they can
-- be reused once a meeting ends.

alter table public.video_meetings add column dial_pin text check (dial_pin ~ '^[0-9]{8}$');
create unique index video_meetings_open_pin_idx on public.video_meetings (dial_pin)
  where status in ('scheduled', 'live');

-- A fresh PIN not used by another open meeting.
create or replace function private.new_dial_pin() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare pin text;
begin
  loop
    pin := ((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 90000000) + 10000000)::text;
    exit when not exists (select 1 from public.video_meetings where dial_pin = pin and status in ('scheduled', 'live'));
  end loop;
  return pin;
end $$;
revoke all on function private.new_dial_pin() from public, anon, authenticated;

create or replace function private.video_meeting_dial_pin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.dial_pin is null then new.dial_pin := private.new_dial_pin(); end if;
  return new;
end $$;
revoke all on function private.video_meeting_dial_pin() from public, anon, authenticated;

create trigger video_meetings_dial_pin before insert on public.video_meetings
  for each row execute function private.video_meeting_dial_pin();

-- Meetings that are still open get a PIN now.
update public.video_meetings set dial_pin = private.new_dial_pin()
  where dial_pin is null and status in ('scheduled', 'live');
