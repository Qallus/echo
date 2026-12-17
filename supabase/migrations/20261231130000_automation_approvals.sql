-- Automations Step 5: Approval blocks, and AI-written messages that wait for
-- a teammate's OK before they're sent.
--  * The engine (service role) adds a pending row and notifies the approver.
--  * The approver (or anyone who can edit the workspace's automations)
--    decides with automation_decide(), which may also edit the AI draft, and
--    adds an 'approval' event that wakes the waiting person.

alter table public.automation_events drop constraint if exists automation_events_kind_check;
alter table public.automation_events add constraint automation_events_kind_check check (kind in (
  'lead_created', 'tag_added', 'tag_removed', 'lead_status', 'deal_added', 'deal_stage',
  'text_received', 'email_received', 'email_opened', 'email_clicked', 'booking_created', 'call_answered', 'form_submitted',
  'call_missed', 'call_ended', 'voicemail', 'ai_outcome', 'recording_ready', 'meeting_ended', 'call_tree', 'approval'));

create table public.automation_approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  automation_id uuid not null references public.automations (id) on delete cascade,
  enrollment_id uuid not null references public.automation_enrollments (id) on delete cascade,
  contact_id uuid references public.crm_contacts (id) on delete cascade,
  node text not null check (char_length(node) <= 40),
  visit integer not null default 0,
  approver_id uuid not null references auth.users (id) on delete cascade,
  message text not null check (char_length(message) <= 1000),
  -- An AI-written message to approve: {via: sms|email, subject, body, lineId}.
  draft jsonb check (draft is null or (jsonb_typeof(draft) = 'object' and pg_column_size(draft) < 32768)),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'expired')),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (enrollment_id, node, visit)
);
create index automation_approvals_approver on public.automation_approvals (approver_id, status);
create index automation_approvals_workspace on public.automation_approvals (workspace_id, status, created_at desc);
create index automation_approvals_automation on public.automation_approvals (automation_id);
create index automation_approvals_contact on public.automation_approvals (contact_id);

alter table public.automation_approvals enable row level security;
grant select on public.automation_approvals to authenticated;
grant select, insert, update, delete on public.automation_approvals to service_role;
-- Seen by the approver and by whoever can see the workspace's automations. Changes go through automation_decide().
create policy automation_approvals_select on public.automation_approvals for select to authenticated
  using (approver_id = (select auth.uid()) or (select private.can_view_automation(workspace_id)));

create function public.automation_decide(p_id uuid, p_approve boolean, p_body text default null, p_subject text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  r public.automation_approvals;
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_subject text := nullif(btrim(coalesce(p_subject, '')), '');
begin
  if v_uid is null then return 'not_allowed'; end if;
  select * into r from public.automation_approvals where id = p_id for update;
  if not found then return 'missing'; end if;
  if r.approver_id <> v_uid and not private.can_edit_automation(r.workspace_id) then return 'not_allowed'; end if;
  if r.status <> 'pending' then return r.status; end if;
  if r.expires_at < now() then return 'expired'; end if;
  update public.automation_approvals set
    status = case when p_approve then 'approved' else 'declined' end, decided_by = v_uid, decided_at = now(),
    draft = case when p_approve and r.draft is not null then r.draft
      || case when v_body is not null then jsonb_build_object('body', left(v_body, 20000)) else '{}'::jsonb end
      || case when v_subject is not null then jsonb_build_object('subject', left(v_subject, 300)) else '{}'::jsonb end
      else r.draft end
  where id = p_id;
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  values (r.workspace_id, 'approval', r.contact_id, jsonb_build_object('approval_id', r.id, 'approved', p_approve));
  perform private.automation_ping();
  return case when p_approve then 'approved' else 'declined' end;
end $$;
revoke all on function public.automation_decide(uuid, boolean, text, text) from public, anon;
grant execute on function public.automation_decide(uuid, boolean, text, text) to authenticated;
