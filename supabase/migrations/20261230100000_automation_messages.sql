-- Automations Step 3: message events and scheduled runs.
--  * Texts into a customer's Redial line become `text_received` events in every
--    workspace of the line's owner (and teammates who can text from it) that has
--    a live automation, matched to a contact there by the last 10 digits.
--  * Opens and clicks on workspace emails (automation and CRM sends) are now
--    tracked like staff email, and become `email_opened` / `email_clicked` events.
--  * automation_runs remembers which scheduled and date-field runs already
--    happened, so each runs once.

-- New event kinds (some are for later steps: email_received, booking_created,
-- call_answered, form_submitted).
alter table public.automation_events drop constraint if exists automation_events_kind_check;
alter table public.automation_events add constraint automation_events_kind_check check (kind in (
  'lead_created', 'tag_added', 'tag_removed', 'lead_status', 'deal_added', 'deal_stage',
  'text_received', 'email_received', 'email_opened', 'email_clicked', 'booking_created', 'call_answered', 'form_submitted'));
create index if not exists automation_events_contact_kind on public.automation_events (contact_id, kind, created_at desc) where contact_id is not null;

-- Wait-for and goals look for an enrollment's contact quickly.
create index if not exists automation_enrollments_contact_active on public.automation_enrollments (contact_id) where status = 'active';

-- Scheduled and date-field runs that already happened.
create table public.automation_runs (
  automation_id uuid not null references public.automations (id) on delete cascade,
  run_key text not null check (char_length(run_key) <= 80),
  enrolled integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (automation_id, run_key)
);
alter table public.automation_runs enable row level security;
grant select, insert, update, delete on public.automation_runs to service_role;
-- No user policies: only the engine (service role) uses it.

-- A contact in a workspace by phone number (last 10 digits).
create function private.contact_for_phone(p_ws uuid, p_number text) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.crm_contacts c
  where c.workspace_id = p_ws
    and length(regexp_replace(coalesce(p_number, ''), '\D', '', 'g')) >= 10
    and right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 10) = right(regexp_replace(p_number, '\D', '', 'g'), 10)
  order by c.updated_at desc nulls last
  limit 1;
$$;
revoke execute on function private.contact_for_phone(uuid, text) from public, anon, authenticated;

-- Inbound text on a Redial line -> text_received in the line people's workspaces.
create function private.automation_text_received() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_any boolean := false;
  v_ws uuid;
begin
  for v_ws in
    select distinct m.workspace_id from public.workspace_members m
    where m.user_id in (
      select l.owner_id from public.redial_lines l where l.id = new.line_id
      union
      select g.user_id from public.redial_line_grants g where g.line_id = new.line_id and 'send_texts' = any (g.capabilities)
    )
  loop
    if private.automations_live(v_ws) then
      insert into public.automation_events (workspace_id, kind, contact_id, data)
      values (v_ws, 'text_received', private.contact_for_phone(v_ws, new.from_number),
        jsonb_build_object('line_id', new.line_id, 'from', new.from_number, 'body', left(coalesce(new.body, ''), 500), 'message_id', new.id));
      v_any := true;
    end if;
  end loop;
  if v_any then perform private.automation_ping(); end if;
  return null;
exception when others then
  raise warning 'automation_text_received: %', sqlerrm;
  return null;
end $$;
revoke execute on function private.automation_text_received() from public, anon, authenticated;

create trigger phone_messages_automation_inbound after insert on public.phone_messages
  for each row when (new.direction = 'inbound' and new.line_id is not null)
  execute function private.automation_text_received();

-- Opens and clicks on workspace emails.
alter table public.workspace_emails add column if not exists opened_at timestamptz;
alter table public.workspace_emails add column if not exists clicked_at timestamptz;
grant select (opened_at, clicked_at) on public.workspace_emails to authenticated;
create index if not exists workspace_emails_provider on public.workspace_emails (provider_id) where provider_id is not null;

-- Same as 20261107090000, plus workspace emails: their first open and click are
-- stamped, and each open or click is an automation event when something is live.
create or replace function public.email_track_event(
  p_svix_id text, p_provider_id text, p_type text, p_at timestamptz, p_to text default null,
  p_url text default null, p_detail text default null, p_hard_bounce boolean default false
) returns boolean
-- security definer (new): it now reaches the private automation helpers. Only
-- the service role may call it, as before.
language plpgsql security definer set search_path = '' as $$
declare
  v_send uuid;
  v_to text;
  v_we record;
begin
  select id, to_email into v_send, v_to from public.email_sends where provider_id = p_provider_id order by created_at desc limit 1;
  insert into public.email_events (svix_id, send_id, provider_id, type, url, detail, created_at)
  values (p_svix_id, v_send, p_provider_id, p_type, left(p_url, 2000), left(p_detail, 1000), coalesce(p_at, now()))
  on conflict (svix_id) do nothing;
  if not found then return false; end if;

  if v_send is not null then
    update public.email_sends set
      delivered_at = case when p_type = 'delivered' then coalesce(delivered_at, p_at) else delivered_at end,
      opened_at = case when p_type = 'opened' then coalesce(opened_at, p_at) else opened_at end,
      clicked_at = case when p_type = 'clicked' then coalesce(clicked_at, p_at) else clicked_at end,
      bounced_at = case when p_type = 'bounced' then coalesce(bounced_at, p_at) else bounced_at end,
      complained_at = case when p_type = 'complained' then coalesce(complained_at, p_at) else complained_at end,
      open_count = open_count + (p_type = 'opened')::int,
      click_count = click_count + (p_type = 'clicked')::int,
      last_event = p_type
    where id = v_send;
  elsif p_type in ('opened', 'clicked') and p_provider_id is not null then
    select id, workspace_id, contact_id, to_email into v_we from public.workspace_emails where provider_id = p_provider_id order by created_at desc limit 1;
    if v_we.id is not null then
      v_to := v_we.to_email;
      update public.workspace_emails set
        opened_at = coalesce(opened_at, p_at),
        clicked_at = case when p_type = 'clicked' then coalesce(clicked_at, p_at) else clicked_at end
      where id = v_we.id;
      if v_we.contact_id is not null and private.automations_live(v_we.workspace_id) then
        insert into public.automation_events (workspace_id, kind, contact_id, data)
        values (v_we.workspace_id, case when p_type = 'opened' then 'email_opened' else 'email_clicked' end, v_we.contact_id,
          jsonb_build_object('email_id', v_we.id, 'url', left(p_url, 500)));
        perform private.automation_ping();
      end if;
    end if;
  end if;

  v_to := lower(coalesce(v_to, p_to));
  if v_to is not null and (p_type = 'complained' or (p_type = 'bounced' and p_hard_bounce)) then
    insert into public.email_unsubscribes (email, reason) values (v_to, p_type) on conflict (email) do nothing;
  end if;
  return true;
end $$;
revoke all on function public.email_track_event(text, text, text, timestamptz, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.email_track_event(text, text, text, timestamptz, text, text, text, boolean) to service_role;
