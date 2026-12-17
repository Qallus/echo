-- The guest join page shows whose meeting it is: the host's name and, when
-- they've set one on their profile, their business name. Anyone with the
-- join code could already see the host's name; the company is the same kind
-- of public-facing detail (it's on their invites).

create or replace function public.video_meeting_public(p_code text)
returns jsonb
language sql
stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'title', v.title, 'status', v.status, 'lobby', v.lobby, 'record', v.record,
    'scheduled_start', v.scheduled_start, 'host', coalesce(nullif(p.full_name, ''), 'Your host'),
    'company', nullif(trim(coalesce(p.company, '')), ''))
  from public.video_meetings v left join public.profiles p on p.id = v.host_id
  where v.join_code = lower(trim(p_code));
$$;
