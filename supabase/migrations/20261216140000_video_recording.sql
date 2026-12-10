-- Video step 4: recording. LiveKit's egress records the meeting's mixed audio
-- straight into the recordings bucket; its webhook then creates the Echo
-- recording (source video_call) and transcription runs as for any recording.
-- Speaker turns (who was talking when, from members' browsers) put real names
-- on the transcript's speakers.

-- One row per recording started in a meeting (a meeting can be recorded more than once).
create table public.video_egresses (
  egress_id text primary key check (char_length(egress_id) <= 100),
  meeting_id uuid not null references public.video_meetings(id) on delete cascade,
  recording_id uuid not null unique,            -- the Echo recording it becomes (created when the file is ready)
  storage_path text not null check (char_length(storage_path) <= 500),
  started_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'done', 'failed')),
  error text check (char_length(error) <= 1000),
  file_started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index video_egresses_meeting_idx on public.video_egresses (meeting_id);

-- Who was speaking when, logged by members' browsers while a recording runs.
create table public.video_speaker_turns (
  id bigint generated always as identity primary key,
  meeting_id uuid not null references public.video_meetings(id) on delete cascade,
  identity text not null check (char_length(identity) <= 100),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ended_at >= started_at)
);
create index video_speaker_turns_meeting_idx on public.video_speaker_turns (meeting_id, started_at);

grant select, insert on public.video_egresses to authenticated;
grant select, insert on public.video_speaker_turns to authenticated;
alter table public.video_egresses enable row level security;
alter table public.video_speaker_turns enable row level security;

-- Recordings are started by whoever runs the meeting; the workspace can see them.
create policy video_egresses_select on public.video_egresses for select to authenticated
  using ((select private.video_meeting_member(meeting_id)));
create policy video_egresses_insert on public.video_egresses for insert to authenticated
  with check (started_by = (select auth.uid()) and (select private.video_meeting_runner(meeting_id)));

-- Any member in the meeting may log speaker turns; the workspace can read them.
create policy video_speaker_turns_select on public.video_speaker_turns for select to authenticated
  using ((select private.video_meeting_member(meeting_id)));
create policy video_speaker_turns_insert on public.video_speaker_turns for insert to authenticated
  with check ((select private.video_meeting_member(meeting_id)));

create trigger video_egresses_updated_at before update on public.video_egresses
  for each row execute function public.set_updated_at();
