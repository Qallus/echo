-- Automations (standalone builder, step 1 of docs/AUTOMATIONS_CANVAS_PLAN.md).
-- A visual flow of email, SMS, voice, CRM and AI blocks. Kept apart from Call
-- Tree (call_flows) until Jeremy has checked it.
--
-- * automations: one per flow. workspace_id is the workspace whose CRM it runs
--   on; null means Redial staff's own CRM (Admin). The draft is edited in the
--   builder and saved with a revision check (draft_rev).
-- * automation_versions: what was published, never changed afterwards. Written
--   only by automation_publish(); automation_rollback() makes an older one live.
--
-- Access: workspace automations: any member of the workspace (like the
-- workspace CRM); deleting: its maker or a workspace owner/admin. Staff
-- automations: staff with comms.view (see) / comms.manage (change).

create table public.automations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  draft jsonb not null default '{}'::jsonb check (jsonb_typeof(draft) = 'object' and pg_column_size(draft) < 524288),
  draft_rev integer not null default 0,
  draft_updated_at timestamptz not null default now(),
  draft_updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'live', 'paused')),
  published_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index automations_workspace_idx on public.automations (workspace_id, draft_updated_at desc);
create index automations_owner_idx on public.automations (owner_id);

create table public.automation_versions (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.automations (id) on delete cascade,
  version integer not null check (version > 0),
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  note text check (char_length(note) <= 300),
  published_by uuid references auth.users (id) on delete set null,
  published_at timestamptz not null default now(),
  unique (automation_id, version)
);
create index automation_versions_published_by_idx on public.automation_versions (published_by);
alter table public.automations add constraint automations_published_version_fk
  foreign key (published_version_id) references public.automation_versions (id) on delete set null;
create index automations_published_version_idx on public.automations (published_version_id);

-- Draft revisions, and live/paused only once something is published.
create function private.automation_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.draft is distinct from old.draft then
    new.draft_rev := old.draft_rev + 1;
    new.draft_updated_at := now();
    new.draft_updated_by := (select auth.uid());
  end if;
  if new.status <> 'draft' and new.published_version_id is null then
    raise exception 'Publish the automation first.' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function private.automation_touch() from public, anon, authenticated;
create trigger automations_touch before update on public.automations for each row execute function private.automation_touch();

create function private.can_view_automation(p_ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_ws is null then private.staff_can('comms.view') else private.is_member(p_ws) end;
$$;
create function private.can_edit_automation(p_ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_ws is null then private.staff_can('comms.manage') else private.is_member(p_ws) end;
$$;
revoke execute on function private.can_view_automation(uuid), private.can_edit_automation(uuid) from public, anon;
grant execute on function private.can_view_automation(uuid), private.can_edit_automation(uuid) to authenticated;

revoke all on public.automations, public.automation_versions from anon, authenticated;
grant select, insert, delete on public.automations to authenticated;
grant update (name, draft, status) on public.automations to authenticated;
grant select on public.automation_versions to authenticated;

alter table public.automations enable row level security;
alter table public.automation_versions enable row level security;

create policy automations_select on public.automations for select to authenticated
  using ((select private.can_view_automation(workspace_id)));
create policy automations_insert on public.automations for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.can_edit_automation(workspace_id)));
create policy automations_update on public.automations for update to authenticated
  using ((select private.can_edit_automation(workspace_id)))
  with check ((select private.can_edit_automation(workspace_id)));
create policy automations_delete on public.automations for delete to authenticated
  using (
    case when workspace_id is null then (select private.staff_can('comms.manage'))
    else owner_id = (select auth.uid()) or (select private.has_role(workspace_id, array['owner', 'admin']::public.workspace_role[])) end
  );
create policy automation_versions_select on public.automation_versions for select to authenticated
  using (exists (select 1 from public.automations a where a.id = automation_id and (select private.can_view_automation(a.workspace_id))));

-- Publish the saved draft as the next version and make it live.
create function public.automation_publish(p_automation uuid, p_note text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid;
  v_draft jsonb;
  v_version integer;
  v_id uuid;
begin
  select workspace_id, draft into v_ws, v_draft from public.automations where id = p_automation for update;
  if not found or not private.can_edit_automation(v_ws) then raise exception 'You can''t publish this automation.' using errcode = '42501'; end if;
  if v_draft is null or v_draft = '{}'::jsonb then raise exception 'The automation is empty.' using errcode = '22023'; end if;
  select coalesce(max(version), 0) + 1 into v_version from public.automation_versions where automation_id = p_automation;
  insert into public.automation_versions (automation_id, version, definition, note, published_by)
  values (p_automation, v_version, v_draft, nullif(left(trim(coalesce(p_note, '')), 300), ''), (select auth.uid()))
  returning id into v_id;
  update public.automations set published_version_id = v_id, status = 'live' where id = p_automation;
  return v_version;
end $$;

-- Make an earlier version live again, and copy it into the draft.
create function public.automation_rollback(p_automation uuid, p_version integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid;
  v_id uuid;
  v_def jsonb;
begin
  select workspace_id into v_ws from public.automations where id = p_automation;
  if not found or not private.can_edit_automation(v_ws) then raise exception 'You can''t change this automation.' using errcode = '42501'; end if;
  select id, definition into v_id, v_def from public.automation_versions where automation_id = p_automation and version = p_version;
  if v_id is null then raise exception 'That version doesn''t exist.' using errcode = '22023'; end if;
  update public.automations set published_version_id = v_id, draft = v_def where id = p_automation;
end $$;

revoke execute on function public.automation_publish(uuid, text), public.automation_rollback(uuid, integer) from public, anon;
grant execute on function public.automation_publish(uuid, text), public.automation_rollback(uuid, integer) to authenticated;
