-- Outgoing webhooks (Developer -> Webhooks). An endpoint belongs to one
-- workspace and the owner or admin who made it. Events:
--   recording.ready  a recording in the workspace was transcribed
--   call.completed   a call ended on a Redial line the endpoint's maker owns
--   sms.received     a text arrived on a Redial line the endpoint's maker owns
-- Triggers queue a delivery and ping the app (pg_net) to send it now; the
-- 5-minute cron retries. Queuing can never break a call, text or recording.
-- The signing secret is stored encrypted by the app and can't be read back.

create table public.webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  url text not null check (url ~ '^https://' and char_length(url) <= 500),
  secret text not null,
  events text[] not null check (cardinality(events) between 1 and 3 and events <@ array['recording.ready', 'call.completed', 'sms.received']),
  active boolean not null default true,
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create index webhook_endpoints_workspace_idx on public.webhook_endpoints (workspace_id);
create index webhook_endpoints_created_by_idx on public.webhook_endpoints (created_by);

create table public.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  endpoint_id uuid not null references public.webhook_endpoints (id) on delete cascade,
  event text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  response_status int,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index webhook_deliveries_endpoint_idx on public.webhook_deliveries (endpoint_id, created_at desc);
create index webhook_deliveries_due_idx on public.webhook_deliveries (next_attempt_at) where status = 'pending';

revoke all on public.webhook_endpoints, public.webhook_deliveries from anon, authenticated;
grant select (id, workspace_id, created_by, url, events, active, removed_at, created_at) on public.webhook_endpoints to authenticated;
grant insert (workspace_id, created_by, url, secret, events) on public.webhook_endpoints to authenticated;
grant update (active, removed_at) on public.webhook_endpoints to authenticated;
-- The log shows what was sent and how it went, not the contents.
grant select (id, endpoint_id, event, status, attempts, next_attempt_at, response_status, error, created_at, sent_at) on public.webhook_deliveries to authenticated;
alter table public.webhook_endpoints enable row level security;
alter table public.webhook_deliveries enable row level security;

create policy "webhook_endpoints_select" on public.webhook_endpoints for select to authenticated
  using ((select private.has_role(workspace_id, '{owner,admin}')));
create policy "webhook_endpoints_insert" on public.webhook_endpoints for insert to authenticated
  with check (created_by = (select auth.uid()) and (select private.has_role(workspace_id, '{owner,admin}')));
create policy "webhook_endpoints_update" on public.webhook_endpoints for update to authenticated
  using ((select private.has_role(workspace_id, '{owner,admin}')))
  with check ((select private.has_role(workspace_id, '{owner,admin}')));
create policy "webhook_deliveries_select" on public.webhook_deliveries for select to authenticated
  using (exists (select 1 from public.webhook_endpoints e where e.id = endpoint_id and e.created_by = (select auth.uid())));

-- Queue one event. Calls and texts match by the maker, recordings by workspace.
create function private.queue_webhook(p_event text, p_owner uuid, p_workspace uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  n int;
  url text;
  secret text;
begin
  insert into public.webhook_deliveries (endpoint_id, event, payload)
  select e.id, p_event, p_data from public.webhook_endpoints e
  where e.active and e.removed_at is null and p_event = any(e.events)
    and ((p_owner is not null and e.created_by = p_owner) or (p_workspace is not null and e.workspace_id = p_workspace));
  get diagnostics n = row_count;
  if n = 0 then return; end if;
  url := (select decrypted_secret from vault.decrypted_secrets where name = 'notify_deliver_url' limit 1);
  secret := private.notify_secret();
  if url is null or secret is null then return; end if;
  perform net.http_post(
    url := replace(url, '/api/notifications/deliver', '/api/webhooks/out'),
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Echo-Secret', secret),
    timeout_milliseconds := 10000
  );
exception when others then
  raise warning 'queue_webhook: %', sqlerrm;
end $$;
revoke execute on function private.queue_webhook(text, uuid, uuid, jsonb) from public, anon, authenticated;

create function private.webhook_call() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.ended_at is not null and old.ended_at is null then
    perform private.queue_webhook('call.completed', new.owner_id, null, jsonb_build_object('call_id', new.id));
  end if;
  return null;
end $$;
create trigger redial_calls_webhook after update of ended_at on public.redial_calls
  for each row execute function private.webhook_call();

create function private.webhook_recording() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'generated' and old.status is distinct from new.status and new.deleted_at is null then
    perform private.queue_webhook('recording.ready', null, new.workspace_id, jsonb_build_object('recording_id', new.id));
  end if;
  return null;
end $$;
create trigger recordings_webhook after update of status on public.recordings
  for each row execute function private.webhook_recording();

create function private.webhook_text() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  if new.direction = 'inbound' and new.line_id is not null then
    select l.owner_id into v_owner from public.redial_lines l where l.id = new.line_id;
    perform private.queue_webhook('sms.received', v_owner, null,
      jsonb_build_object('message_id', new.id, 'from', new.from_number, 'to', new.to_number, 'body', new.body));
  end if;
  return null;
end $$;
create trigger phone_messages_webhook after insert on public.phone_messages
  for each row execute function private.webhook_text();

revoke execute on function private.webhook_call(), private.webhook_recording(), private.webhook_text() from public, anon, authenticated;

notify pgrst, 'reload schema';
