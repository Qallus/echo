-- Automations Step 7a: staff automations on Redial's own CRM (workspace_id
-- null), from Admin -> Automation.
--  * Events and approvals can belong to staff (workspace_id null).
--  * "Is anything live" and the contact lookups treat null as the staff CRM.
--  * Adding and removing people works on staff automations (staff_can('comms.manage')).
--  * Staff can see their automations' people and steps.
--  * Texts to the platform number (no Redial line) and opens/clicks on staff
--    email become text_received / email_opened / email_clicked staff events.
--  * Staff-only triggers: waitlist_joined, signup, purchase.

alter table public.automation_events alter column workspace_id drop not null;
alter table public.automation_approvals alter column workspace_id drop not null;

alter table public.automation_events drop constraint if exists automation_events_kind_check;
alter table public.automation_events add constraint automation_events_kind_check check (kind in (
  'lead_created', 'tag_added', 'tag_removed', 'lead_status', 'deal_added', 'deal_stage',
  'text_received', 'email_received', 'email_opened', 'email_clicked', 'booking_created', 'call_answered', 'form_submitted',
  'call_missed', 'call_ended', 'voicemail', 'ai_outcome', 'recording_ready', 'meeting_ended', 'call_tree', 'approval',
  'waitlist_joined', 'signup', 'purchase'));

-- Null means the staff CRM.
create or replace function private.automations_live(p_ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_ws is null
    then exists (select 1 from public.automations a where a.workspace_id is null and a.status = 'live')
    else exists (select 1 from public.automations a where a.workspace_id = p_ws and a.status = 'live') end;
$$;

create or replace function private.contact_for_phone(p_ws uuid, p_number text) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.crm_contacts c
  where c.workspace_id is not distinct from p_ws
    and length(regexp_replace(coalesce(p_number, ''), '\D', '', 'g')) >= 10
    and right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 10) = right(regexp_replace(p_number, '\D', '', 'g'), 10)
  order by c.updated_at desc nulls last
  limit 1;
$$;

-- A staff CRM contact by email.
create function private.staff_contact_for_email(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.crm_contacts c
  where c.workspace_id is null and nullif(btrim(coalesce(p_email, '')), '') is not null and lower(c.email) = lower(btrim(p_email))
  order by c.created_at limit 1;
$$;
revoke execute on function private.staff_contact_for_email(text) from public, anon, authenticated;

create or replace function public.automation_enroll(p_automation uuid, p_contacts uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid;
  v_status text;
  v_version uuid;
  v_def jsonb;
  v_start text;
  n int;
begin
  select a.workspace_id, a.status, a.published_version_id into v_ws, v_status, v_version from public.automations a where a.id = p_automation;
  if not found or not private.can_edit_automation(v_ws) then raise exception 'You can''t change this automation.' using errcode = '42501'; end if;
  if v_status <> 'live' then raise exception 'Publish the automation (and resume it if paused) first.' using errcode = '22023'; end if;
  select definition into v_def from public.automation_versions where id = v_version;
  select nd -> 'next' ->> 'next' into v_start from jsonb_array_elements(v_def -> 'nodes') nd where nd ->> 'type' = 'trigger.manual' limit 1;
  if not exists (select 1 from jsonb_array_elements(v_def -> 'nodes') nd where nd ->> 'type' = 'trigger.manual') then
    raise exception 'This automation doesn''t start with "Added by hand".' using errcode = '22023';
  end if;
  if cardinality(p_contacts) > 500 then raise exception 'Up to 500 people at a time.' using errcode = '22023'; end if;
  insert into public.automation_enrollments (automation_id, version_id, workspace_id, contact_id, node, status, source, added_by, exited_at, exit_reason)
  select p_automation, v_version, v_ws, c.id, v_start,
    case when v_start is null then 'done' else 'active' end, 'manual', (select auth.uid()),
    case when v_start is null then now() end, case when v_start is null then 'Nothing after the trigger' end
  from public.crm_contacts c
  where c.id = any (p_contacts) and c.workspace_id is not distinct from v_ws
    and not exists (select 1 from public.automation_enrollments e where e.automation_id = p_automation and e.contact_id = c.id and e.status = 'active');
  get diagnostics n = row_count;
  if n > 0 then perform private.automation_ping(); end if;
  return n;
end $$;

create or replace function public.automation_exit(p_enrollment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  select workspace_id into v_ws from public.automation_enrollments where id = p_enrollment;
  if not found or not private.can_edit_automation(v_ws) then raise exception 'You can''t change this automation.' using errcode = '42501'; end if;
  update public.automation_enrollments set status = 'exited', exited_at = now(), updated_at = now(),
    exit_reason = 'Removed by ' || coalesce((select full_name from public.profiles where id = (select auth.uid())), 'a teammate')
  where id = p_enrollment and status = 'active';
end $$;

drop policy automation_enrollments_select on public.automation_enrollments;
create policy automation_enrollments_select on public.automation_enrollments for select to authenticated
  using ((select private.can_view_automation(workspace_id)));
drop policy automation_steps_select on public.automation_steps;
create policy automation_steps_select on public.automation_steps for select to authenticated
  using (exists (select 1 from public.automation_enrollments e where e.id = enrollment_id and (select private.can_view_automation(e.workspace_id))));

-- Texts to the platform number (not a Redial line) -> a staff text_received.
create function private.automation_staff_text_received() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.automations_live(null) then
    insert into public.automation_events (workspace_id, kind, contact_id, data)
    values (null, 'text_received', private.contact_for_phone(null, new.from_number),
      jsonb_build_object('from', new.from_number, 'body', left(coalesce(new.body, ''), 500), 'message_id', new.id));
    perform private.automation_ping();
  end if;
  return null;
exception when others then
  raise warning 'automation_staff_text_received: %', sqlerrm;
  return null;
end $$;
revoke execute on function private.automation_staff_text_received() from public, anon, authenticated;
create trigger phone_messages_automation_staff_inbound after insert on public.phone_messages
  for each row when (new.direction = 'inbound' and new.line_id is null)
  execute function private.automation_staff_text_received();

-- Opens and clicks on staff email (email_sends) to a staff CRM contact.
create function private.automation_staff_email_engaged() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_kind text;
begin
  v_kind := case when new.click_count > old.click_count then 'email_clicked' when new.open_count > old.open_count then 'email_opened' end;
  if v_kind is null or new.contact_id is null or not private.automations_live(null) then return null; end if;
  if not exists (select 1 from public.crm_contacts c where c.id = new.contact_id and c.workspace_id is null) then return null; end if;
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  values (null, v_kind, new.contact_id, jsonb_build_object('send_id', new.id));
  perform private.automation_ping();
  return null;
exception when others then
  raise warning 'automation_staff_email_engaged: %', sqlerrm;
  return null;
end $$;
revoke execute on function private.automation_staff_email_engaged() from public, anon, authenticated;
create trigger email_sends_automation_engaged after update of open_count, click_count on public.email_sends
  for each row execute function private.automation_staff_email_engaged();

-- Staff-only triggers ---------------------------------------------------------

-- Joined the waitlist (the join adds or links a staff CRM contact).
create function private.automation_waitlist_joined() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.contact_id is null or (tg_op = 'UPDATE' and old.contact_id is not null) or not private.automations_live(null) then return null; end if;
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  values (null, 'waitlist_joined', new.contact_id, jsonb_build_object('waitlist_id', new.id, 'email', new.email,
    'products', to_jsonb(new.products), 'account_type', new.account_type));
  perform private.automation_ping();
  return null;
exception when others then
  raise warning 'automation_waitlist_joined: %', sqlerrm;
  return null;
end $$;
revoke execute on function private.automation_waitlist_joined() from public, anon, authenticated;
create trigger app_waitlist_automation after insert or update of contact_id on public.app_waitlist
  for each row execute function private.automation_waitlist_joined();

-- New account. The engine adds a staff CRM contact if there isn't one for the email.
create function private.automation_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_email text;
begin
  if not private.automations_live(null) then return null; end if;
  select u.email into v_email from auth.users u where u.id = new.id;
  if v_email is null then return null; end if;
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  values (null, 'signup', private.staff_contact_for_email(v_email),
    jsonb_build_object('user_id', new.id, 'email', v_email, 'name', coalesce(new.full_name, '')));
  perform private.automation_ping();
  return null;
exception when others then
  raise warning 'automation_signup: %', sqlerrm;
  return null;
end $$;
revoke execute on function private.automation_signup() from public, anon, authenticated;
create trigger profiles_automation_signup after insert on public.profiles
  for each row execute function private.automation_signup();

-- An order is paid, or a subscription starts or is canceled.
create function private.automation_purchase() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_event text;
  v_email text;
  v_name text;
  v_data jsonb;
begin
  if not private.automations_live(null) then return null; end if;
  if tg_table_name = 'orders' then
    if new.status <> 'paid' or (tg_op = 'UPDATE' and old.status = 'paid') then return null; end if;
    v_event := 'paid';
    v_email := coalesce(nullif(btrim(new.email), ''), (select u.email from auth.users u where u.id = new.user_id));
    v_data := jsonb_build_object('order_id', new.id, 'number', new.number, 'total', new.total, 'currency', new.currency, 'kind', new.kind);
  else
    if new.status in ('active', 'trialing') and (tg_op = 'INSERT' or old.status not in ('active', 'trialing')) then v_event := 'started';
    elsif new.status = 'canceled' and tg_op = 'UPDATE' and old.status <> 'canceled' then v_event := 'canceled';
    else return null; end if;
    v_email := (select u.email from auth.users u where u.id = new.user_id);
    v_data := jsonb_build_object('subscription_id', new.id, 'status', new.status);
  end if;
  if v_email is null then return null; end if;
  v_name := coalesce((select p.full_name from public.profiles p where p.id = new.user_id), '');
  insert into public.automation_events (workspace_id, kind, contact_id, data)
  values (null, 'purchase', private.staff_contact_for_email(v_email),
    v_data || jsonb_build_object('event', v_event, 'email', v_email, 'name', v_name, 'user_id', new.user_id));
  perform private.automation_ping();
  return null;
exception when others then
  raise warning 'automation_purchase: %', sqlerrm;
  return null;
end $$;
revoke execute on function private.automation_purchase() from public, anon, authenticated;
create trigger orders_automation_purchase after insert or update of status on public.orders
  for each row execute function private.automation_purchase();
create trigger subscriptions_automation_purchase after insert or update of status on public.subscriptions
  for each row execute function private.automation_purchase();
