-- Account deletion (required by Google Play and the App Store).
-- 1. A person asks for it in Settings -> Account or in the app; they can
--    cancel until staff act. The request is a row here.
-- 2. Staff with users.manage delete it in Admin -> Users -> the person:
--    admin_delete_account_files() lists their stored files, the app removes
--    them through the Storage API, admin_delete_account() deletes their
--    Personal workspace and any workspace where they're the only member
--    (recordings, transcripts and summaries go with it) and writes the audit
--    log, then the app deletes the login, which removes everything else tied
--    to the person (lines, calls, connections, notifications, membership).
--    It refuses while they have an active subscription or own a workspace
--    other people still use.

create table public.account_deletion_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text check (char_length(reason) <= 1000),
  source text not null default 'web' check (source in ('web', 'app')),
  requested_at timestamptz not null default now(),
  cancelled_at timestamptz
);

revoke all on public.account_deletion_requests from anon, authenticated;
grant select, insert, update (reason, source, requested_at, cancelled_at) on public.account_deletion_requests to authenticated;
alter table public.account_deletion_requests enable row level security;

create policy "deletion_select" on public.account_deletion_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select private.staff_can('users.view')));
create policy "deletion_insert" on public.account_deletion_requests for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "deletion_update" on public.account_deletion_requests for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Workspaces that go with the person: their Personal workspace, and any
-- workspace where they're the only member.
create function private.deletion_workspaces(p_user uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select w.id from public.workspaces w
  where exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id = p_user)
    and (w.is_personal or not exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id <> p_user));
$$;

-- Checks shared by both steps; raises with a message staff can act on.
create function private.deletion_check(p_user uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare blocking text;
begin
  if not private.staff_can('users.manage') then raise exception 'Staff only' using errcode = '42501'; end if;
  if p_user = (select auth.uid()) then raise exception 'You can''t delete your own account here.' using errcode = '42501'; end if;
  if exists (select 1 from public.platform_staff s where s.user_id = p_user) then
    raise exception 'Remove this person from staff first.' using errcode = '42501';
  end if;
  if exists (select 1 from public.subscriptions s where s.user_id = p_user and s.status in ('active', 'trialing', 'past_due', 'unpaid')) then
    raise exception 'Cancel their subscription in Stripe first.' using errcode = '42501';
  end if;
  select string_agg(w.name, ', ') into blocking
  from public.workspaces w join public.workspace_members m on m.workspace_id = w.id and m.user_id = p_user and m.role = 'owner'
  where not w.is_personal and exists (select 1 from public.workspace_members o where o.workspace_id = w.id and o.user_id <> p_user);
  if blocking is not null then
    raise exception 'They own workspaces other people use (%). Transfer ownership first.', blocking using errcode = '42501';
  end if;
end $$;

-- Step 1: every stored file that goes with the person.
create function public.admin_delete_account_files(p_user uuid)
returns table (bucket text, path text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.deletion_check(p_user);
  return query
    select o.bucket_id::text, o.name::text from storage.objects o
    where o.owner_id = p_user::text or o.owner = p_user
       or (o.bucket_id = 'recordings' and split_part(o.name, '/', 1) in (select d::text from private.deletion_workspaces(p_user) d))
       or (o.bucket_id = 'redial-voicemail' and o.name in (select c.recording_path from public.redial_calls c where c.owner_id = p_user and c.recording_path is not null));
end $$;

-- Step 2: the data rows. The login is deleted by the app afterwards.
create function public.admin_delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform private.deletion_check(p_user);
  delete from public.workspaces w where w.id in (select private.deletion_workspaces(p_user));
  get diagnostics n = row_count;
  insert into public.admin_audit_log (actor, action, target_type, target_id, detail)
  values ((select auth.uid()), 'user.delete', 'user', p_user::text, jsonb_build_object('workspaces_deleted', n));
end $$;

revoke execute on function private.deletion_workspaces(uuid), private.deletion_check(uuid) from public, anon, authenticated;
revoke execute on function public.admin_delete_account_files(uuid), public.admin_delete_account(uuid) from public, anon;
grant execute on function public.admin_delete_account_files(uuid), public.admin_delete_account(uuid) to authenticated;

notify pgrst, 'reload schema';
