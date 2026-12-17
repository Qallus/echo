-- Short invite links for texts: redial.si/m/<12-character code>. Carriers
-- filter texts with long random links, so a texted guest's key is a short
-- code (about 59 bits) instead of 48 hex characters. Only its hash is stored,
-- as with every guest key. This turns a code into the meeting and the guest
-- it belongs to, so the page can send them to their own link.

create index if not exists video_participants_key_hash_idx
  on public.video_participants (guest_key_hash) where guest_key_hash is not null;

create or replace function public.video_invite_open(p_code text)
returns jsonb
language sql
stable security definer
set search_path = ''
as $$
  select jsonb_build_object('join_code', v.join_code, 'participant_id', g.id)
  from public.video_participants g
  join public.video_meetings v on v.id = g.meeting_id
  where g.role = 'guest'
    and g.guest_key_hash = encode(sha256(convert_to(lower(trim(coalesce(p_code, ''))), 'utf8')), 'hex')
    and length(trim(coalesce(p_code, ''))) between 10 and 20
  limit 1;
$$;

revoke all on function public.video_invite_open(text) from public;
grant execute on function public.video_invite_open(text) to anon, authenticated;
