-- Video step 5a: a recorded video meeting shows on the timeline of each
-- contact (and deal) in it, linking to its Echo recording.
alter table public.crm_activities
  add column if not exists recording_id uuid references public.recordings(id) on delete set null;
create index if not exists crm_activities_recording_idx on public.crm_activities (recording_id) where recording_id is not null;

-- crm_activities grants are per column.
grant select (recording_id), insert (recording_id) on public.crm_activities to authenticated;
