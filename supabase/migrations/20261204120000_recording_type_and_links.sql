-- Recording type and links.
-- 1. recordings.summary_template: the summary template chosen when saving
--    (feature-request, bug-report, sales-call...). Null means Adaptive.
-- 2. recording_attachments: what a recording is linked to (a contact, lead,
--    client or prospect; a pipeline deal; a plan or project; a workspace doc).

alter table public.recordings
  add column if not exists summary_template text
  check (summary_template ~ '^[a-z0-9-]{1,40}$');

create table public.recording_attachments (
  id uuid primary key default gen_random_uuid(),
  recording_id uuid not null references public.recordings(id) on delete cascade,
  target_type text not null check (target_type in ('contact', 'deal', 'plan', 'workspace_doc')),
  target_id uuid not null,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (recording_id, target_type, target_id)
);

create index recording_attachments_target_idx on public.recording_attachments (target_type, target_id);
create index recording_attachments_created_by_idx on public.recording_attachments (created_by);

grant select, insert, delete on public.recording_attachments to authenticated;
alter table public.recording_attachments enable row level security;

-- Anyone who can open the recording sees its links.
create policy recording_attachments_select on public.recording_attachments
  for select to authenticated
  using ((select private.can_access_recording(recording_id)));

-- Linking needs access to the recording AND to the item. The exists checks
-- run under the person's own RLS, so they can only link what they can see.
create policy recording_attachments_insert on public.recording_attachments
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (select private.can_access_recording(recording_id))
    and case target_type
      when 'contact' then exists (select 1 from public.crm_contacts t where t.id = target_id)
      when 'deal' then exists (select 1 from public.crm_deals t where t.id = target_id)
      when 'plan' then exists (select 1 from public.plans t where t.id = target_id)
      when 'workspace_doc' then exists (select 1 from public.workspace_docs t where t.id = target_id)
      else false
    end
  );

create policy recording_attachments_delete on public.recording_attachments
  for delete to authenticated
  using ((select private.can_access_recording(recording_id)));
