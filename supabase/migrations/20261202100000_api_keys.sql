-- REST API keys (/api/v1). A key belongs to one workspace and reads (or,
-- with write access, changes) only that workspace's recordings, transcripts,
-- summaries and action items, plus, if allowed, calls on Redial lines owned
-- by the person who made the key. Only a SHA-256 hash of the key is stored;
-- the key itself is shown once. Owners and admins of the workspace create,
-- see and revoke keys. The API route looks a key up by its hash with the
-- service-role client (documented exception in lib/supabase/admin.ts) and
-- filters every query by the key's workspace.

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  hint text not null check (char_length(hint) <= 40),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  access text not null default 'read' check (access in ('read', 'write')),
  include_calls boolean not null default false,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index api_keys_workspace_idx on public.api_keys (workspace_id);
create index api_keys_created_by_idx on public.api_keys (created_by);

revoke all on public.api_keys from anon, authenticated;
-- The hash is written once and never read back by people.
grant select (id, workspace_id, created_by, name, hint, access, include_calls, created_at, last_used_at, revoked_at) on public.api_keys to authenticated;
grant insert (workspace_id, created_by, name, hint, key_hash, access, include_calls) on public.api_keys to authenticated;
grant update (name, revoked_at) on public.api_keys to authenticated;
alter table public.api_keys enable row level security;

create policy "api_keys_select" on public.api_keys for select to authenticated
  using ((select private.has_role(workspace_id, '{owner,admin}')));
create policy "api_keys_insert" on public.api_keys for insert to authenticated
  with check (created_by = (select auth.uid()) and (select private.has_role(workspace_id, '{owner,admin}')));
create policy "api_keys_update" on public.api_keys for update to authenticated
  using ((select private.has_role(workspace_id, '{owner,admin}')))
  with check ((select private.has_role(workspace_id, '{owner,admin}')));

notify pgrst, 'reload schema';
