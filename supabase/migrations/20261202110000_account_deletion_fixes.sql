-- Account deletion: take only what belongs to the person.
-- * A Personal workspace goes only if they own it.
-- * Files: folders named after the person, their deleted workspaces' audio and
--   their voicemail. Not everything they ever uploaded: recordings they added
--   to a shared Business workspace stay with that workspace.

create or replace function private.deletion_workspaces(p_user uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select w.id from public.workspaces w
  join public.workspace_members me on me.workspace_id = w.id and me.user_id = p_user
  where (w.is_personal and me.role = 'owner')
     or not exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id <> p_user);
$$;

create or replace function public.admin_delete_account_files(p_user uuid)
returns table (bucket text, path text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.deletion_check(p_user);
  return query
    select o.bucket_id::text, o.name::text from storage.objects o
    where (o.bucket_id in ('avatars', 'studio-audio', 'live-agent-media', 'redial-voicemail') and split_part(o.name, '/', 1) = p_user::text)
       or (o.bucket_id = 'recordings' and split_part(o.name, '/', 1) in (select d::text from private.deletion_workspaces(p_user) d))
       or (o.bucket_id = 'redial-voicemail' and o.name in (select c.recording_path from public.redial_calls c where c.owner_id = p_user and c.recording_path is not null));
end $$;
