-- Video calls, step 1: meetings, who was in them, and their chat.
-- The video itself runs on LiveKit (self-hosted); these tables are Redial's
-- record of each meeting so it can link to recordings, contacts, deals,
-- plans and the calendar. Guests (no account) never touch these tables:
-- they join through security-definer functions added in a later step.

alter type public.recording_source add value if not exists 'video_call';

create table public.video_meetings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  host_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Video call' check (char_length(title) between 1 and 200),
  room_name text not null unique default ('rd_' || replace(gen_random_uuid()::text, '-', '')),
  join_code_hash text unique,
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'ended', 'canceled')),
  record text not null default 'ask' check (record in ('off', 'ask', 'auto')),
  lobby boolean not null default true,
  max_people int not null default 10 check (max_people between 2 and 50),
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  notes text check (char_length(notes) <= 20000),
  calendar_event_id uuid references public.calendar_events(id) on delete set null,
  recording_id uuid references public.recordings(id) on delete set null,
  contact_id uuid references public.crm_contacts(id) on delete set null,
  deal_id uuid references public.crm_deals(id) on delete set null,
  plan_id uuid references public.plans(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (scheduled_end is null or scheduled_start is null or scheduled_end >= scheduled_start)
);
create index video_meetings_workspace_idx on public.video_meetings (workspace_id, coalesce(scheduled_start, created_at) desc);
create index video_meetings_host_idx on public.video_meetings (host_id);
create index video_meetings_contact_idx on public.video_meetings (contact_id) where contact_id is not null;
create index video_meetings_deal_idx on public.video_meetings (deal_id) where deal_id is not null;

create table public.video_participants (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.video_meetings(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  contact_id uuid references public.crm_contacts(id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  email text check (char_length(email) <= 320),
  identity text not null default ('p_' || replace(gen_random_uuid()::text, '-', '')),
  role text not null default 'guest' check (role in ('host', 'member', 'guest')),
  admitted boolean not null default false,
  invited_at timestamptz,
  joined_at timestamptz,
  left_at timestamptz,
  created_at timestamptz not null default now(),
  unique (meeting_id, identity)
);
create index video_participants_meeting_idx on public.video_participants (meeting_id);
create index video_participants_user_idx on public.video_participants (user_id) where user_id is not null;

create table public.video_messages (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.video_meetings(id) on delete cascade,
  participant_id uuid references public.video_participants(id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index video_messages_meeting_idx on public.video_messages (meeting_id, created_at);

-- Grants: signed-in users only; RLS decides the rows.
grant select, insert, update, delete on public.video_meetings to authenticated;
grant select, insert, update, delete on public.video_participants to authenticated;
grant select, insert on public.video_messages to authenticated;

alter table public.video_meetings enable row level security;
alter table public.video_participants enable row level security;
alter table public.video_messages enable row level security;

-- Meetings: anyone in the workspace sees them; members and up create their
-- own; the host or a workspace owner/admin changes or deletes them.
create policy video_meetings_select on public.video_meetings for select to authenticated
  using ((select private.is_member(workspace_id)));
create policy video_meetings_insert on public.video_meetings for insert to authenticated
  with check (host_id = (select auth.uid()) and (select private.has_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])));
create policy video_meetings_update on public.video_meetings for update to authenticated
  using ((select private.is_member(workspace_id)) and (host_id = (select auth.uid()) or (select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[]))))
  with check ((select private.is_member(workspace_id)) and (host_id = (select auth.uid()) or (select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[]))));
create policy video_meetings_delete on public.video_meetings for delete to authenticated
  using ((select private.is_member(workspace_id)) and (host_id = (select auth.uid()) or (select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[]))));

-- Is the signed-in user able to see / run this meeting? (Used by the child tables.)
create or replace function private.video_meeting_member(m uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.video_meetings v where v.id = m and private.is_member(v.workspace_id)
  );
$$;
create or replace function private.video_meeting_runner(m uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.video_meetings v where v.id = m and private.is_member(v.workspace_id) and (
      v.host_id = (select auth.uid()) or private.has_role(v.workspace_id, array['owner', 'admin']::public.workspace_role[])
    )
  );
$$;
revoke all on function private.video_meeting_member(uuid) from public;
revoke all on function private.video_meeting_runner(uuid) from public;
grant execute on function private.video_meeting_member(uuid) to authenticated;
grant execute on function private.video_meeting_runner(uuid) to authenticated;

-- Participants: seen by the workspace; managed by whoever runs the meeting.
-- A workspace member may also add themselves (joining a teammate's meeting).
create policy video_participants_select on public.video_participants for select to authenticated
  using ((select private.video_meeting_member(meeting_id)));
create policy video_participants_insert on public.video_participants for insert to authenticated
  with check ((select private.video_meeting_runner(meeting_id)));
create policy video_participants_insert_self on public.video_participants for insert to authenticated
  with check (user_id = (select auth.uid()) and role = 'member' and (select private.video_meeting_member(meeting_id)));
create policy video_participants_update on public.video_participants for update to authenticated
  using ((select private.video_meeting_runner(meeting_id))) with check ((select private.video_meeting_runner(meeting_id)));
create policy video_participants_delete on public.video_participants for delete to authenticated
  using ((select private.video_meeting_runner(meeting_id)));

-- Chat: seen by the workspace; a member posts as one of their own participant rows.
create policy video_messages_select on public.video_messages for select to authenticated
  using ((select private.video_meeting_member(meeting_id)));
create policy video_messages_insert on public.video_messages for insert to authenticated
  with check (
    (select private.video_meeting_member(meeting_id))
    and participant_id is not null
    and exists (select 1 from public.video_participants p where p.id = participant_id and p.meeting_id = video_messages.meeting_id and p.user_id = (select auth.uid()))
  );

create trigger video_meetings_updated_at before update on public.video_meetings
  for each row execute function public.set_updated_at();
