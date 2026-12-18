-- Unlimited accounts: staff can give an account unlimited Redial screening
-- minutes, Echo transcription minutes and texts (for owners, staff and test
-- accounts) without a paid plan. Set only through admin_set_unlimited, which
-- checks users.manage and writes the audit log. The usage functions report a
-- very large allowance plus "unlimited": true, so every limit check keeps
-- working unchanged and screens can show "Unlimited".

create table public.unlimited_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text check (char_length(reason) <= 500),
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

revoke all on public.unlimited_accounts from anon, authenticated;
grant select on public.unlimited_accounts to authenticated;
grant all on public.unlimited_accounts to service_role;
alter table public.unlimited_accounts enable row level security;

create policy "unlimited_accounts_select" on public.unlimited_accounts for select to authenticated
  using (user_id = (select auth.uid()) or private.staff_can('users.view'));

create or replace function private.is_unlimited(p_user uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.unlimited_accounts u where u.user_id = p_user);
$$;
revoke execute on function private.is_unlimited(uuid) from public, anon, authenticated;

create or replace function public.admin_set_unlimited(p_user uuid, p_on boolean, p_reason text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.staff_can('users.manage') then raise exception 'Staff only' using errcode = '42501'; end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then raise exception 'User not found' using errcode = 'P0002'; end if;
  if p_on then
    insert into public.unlimited_accounts (user_id, reason, granted_by)
    values (p_user, nullif(trim(p_reason), ''), (select auth.uid()))
    on conflict (user_id) do update set reason = excluded.reason, granted_by = excluded.granted_by;
  else
    delete from public.unlimited_accounts where user_id = p_user;
  end if;
  insert into public.admin_audit_log (actor, action, target_type, target_id, detail)
  values ((select auth.uid()), case when p_on then 'user.unlimited.on' else 'user.unlimited.off' end, 'user', p_user::text,
    jsonb_build_object('reason', nullif(trim(p_reason), '')));
end $$;
revoke execute on function public.admin_set_unlimited(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_unlimited(uuid, boolean, text) to authenticated;

-- Redial screening minutes: unlimited accounts get a huge allowance.
create or replace function public.redial_usage(p_user uuid default auth.uid())
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  tz text := private.org_timezone();
  month_start timestamptz := date_trunc('month', now() at time zone tz) at time zone tz;
  plan_min int;
  free_min int;
  packs int;
  pack_used int;
  used_sec bigint;
  used_min int;
begin
  if p_user is null or not (p_user = (select auth.uid()) or private.staff_can('users.view') or (select auth.role()) = 'service_role') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select coalesce(sum(c.ai_seconds), 0), coalesce(sum(ceil(c.ai_seconds / 60.0)), 0)::int into used_sec, used_min
  from public.redial_calls c where c.owner_id = p_user and c.ai_seconds > 0 and c.started_at >= month_start;

  if private.is_unlimited(p_user) then
    return jsonb_build_object(
      'used_minutes', used_min, 'used_seconds', used_sec, 'plan_minutes', 1000000, 'free', false, 'pack_minutes', 0,
      'allowance', 1000000, 'remaining_seconds', 60000000, 'period_start', month_start, 'unlimited', true);
  end if;

  select coalesce(sum(p.minutes * greatest(coalesce((i ->> 'quantity')::int, 1), 1)), 0) into plan_min
  from public.subscriptions s
  cross join lateral jsonb_array_elements(s.items) i
  join public.catalog_prices cp on cp.key = i ->> 'price_key'
  join public.catalog_products p on p.id = cp.product_id and p.meter = 'redial' and p.kind in ('bolt_on', 'plan')
  where s.user_id = p_user and s.status in ('active', 'trialing', 'past_due');

  select coalesce((value ->> 'redialFreeMinutes')::int, 10) into free_min from public.platform_settings where key = 'billing';
  free_min := coalesce(free_min, 10);
  if plan_min = 0 then plan_min := free_min; end if;

  select coalesce(sum(p.minutes * oi.quantity), 0) into packs
  from public.order_items oi
  join public.orders o on o.id = oi.order_id and o.user_id = p_user and o.status = 'paid' and o.created_at > now() - interval '365 days'
  join public.catalog_prices cp on cp.key = oi.price_key
  join public.catalog_products p on p.id = cp.product_id and p.meter = 'redial' and p.kind = 'pack';

  -- Pack minutes already spent: minutes over the monthly allowance in earlier
  -- months of the last year (approximated with today's allowance).
  select coalesce(sum(greatest(m.minutes - plan_min, 0)), 0) into pack_used from (
    select date_trunc('month', c.started_at at time zone tz) as mon, sum(ceil(c.ai_seconds / 60.0))::int as minutes
    from public.redial_calls c
    where c.owner_id = p_user and c.ai_seconds > 0 and c.started_at > now() - interval '365 days' and c.started_at < month_start
    group by 1) m;

  return jsonb_build_object(
    'used_minutes', used_min, 'used_seconds', used_sec, 'plan_minutes', plan_min, 'free', plan_min = free_min and not exists (
      select 1 from public.subscriptions s cross join lateral jsonb_array_elements(s.items) i
      join public.catalog_prices cp on cp.key = i ->> 'price_key'
      join public.catalog_products p on p.id = cp.product_id and p.meter = 'redial'
      where s.user_id = p_user and s.status in ('active', 'trialing', 'past_due')),
    'pack_minutes', greatest(packs - pack_used, 0),
    'allowance', plan_min + greatest(packs - pack_used, 0),
    'remaining_seconds', greatest((plan_min + greatest(packs - pack_used, 0)) * 60 - used_min * 60, 0),
    'period_start', month_start, 'unlimited', false);
end $$;

-- Texts: a line whose owner is unlimited gets a huge allowance.
create or replace function public.sms_line_usage(p_line uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  tz text := private.org_timezone();
  month_start timestamptz := date_trunc('month', now() at time zone tz) at time zone tz;
  owner uuid;
  plan_texts int;
  free_texts int;
  packs int;
  pack_used int;
  used int;
begin
  if not (private.can_text_line(p_line) or (select auth.role()) = 'service_role' or private.staff_can('users.view')) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select l.owner_id into owner from public.redial_lines l where l.id = p_line;
  if owner is null then return null; end if;

  select coalesce(sum(pm.segments), 0)::int into used
  from public.phone_messages pm join public.redial_lines l on l.id = pm.line_id and l.owner_id = owner
  where pm.created_at >= month_start and coalesce(pm.status, '') <> 'failed';

  if private.is_unlimited(owner) then
    return jsonb_build_object(
      'used', used, 'plan', 1000000, 'free', 0, 'packs', 0, 'allowance', 1000000,
      'remaining', greatest(1000000 - used, 0), 'period_start', month_start, 'unlimited', true);
  end if;

  select coalesce(sum(p.minutes * greatest(coalesce((i ->> 'quantity')::int, 1), 1)), 0) into plan_texts
  from public.subscriptions s
  cross join lateral jsonb_array_elements(s.items) i
  join public.catalog_prices cp on cp.key = i ->> 'price_key'
  join public.catalog_products p on p.id = cp.product_id and p.meter = 'sms' and p.kind in ('bolt_on', 'plan')
  where s.user_id = owner and s.status in ('active', 'trialing', 'past_due');

  select coalesce((value ->> 'freeTexts')::int, 25) into free_texts from public.platform_settings where key = 'sms_billing';
  free_texts := coalesce(free_texts, 25);
  plan_texts := plan_texts + free_texts;

  select coalesce(sum(p.minutes * oi.quantity), 0) into packs
  from public.order_items oi
  join public.orders o on o.id = oi.order_id and o.user_id = owner and o.status = 'paid' and o.created_at > now() - interval '365 days'
  join public.catalog_prices cp on cp.key = oi.price_key
  join public.catalog_products p on p.id = cp.product_id and p.meter = 'sms' and p.kind = 'pack';

  -- Pack texts already spent: texts over the monthly allowance in earlier months.
  select coalesce(sum(greatest(m.n - plan_texts, 0)), 0) into pack_used from (
    select date_trunc('month', pm.created_at at time zone tz) as mon, sum(pm.segments)::int as n
    from public.phone_messages pm join public.redial_lines l on l.id = pm.line_id and l.owner_id = owner
    where pm.created_at > now() - interval '365 days' and pm.created_at < month_start and coalesce(pm.status, '') <> 'failed'
    group by 1) m;

  return jsonb_build_object(
    'used', used, 'plan', plan_texts, 'free', free_texts, 'packs', greatest(packs - pack_used, 0),
    'allowance', plan_texts + greatest(packs - pack_used, 0),
    'remaining', greatest(plan_texts + greatest(packs - pack_used, 0) - used, 0),
    'period_start', month_start, 'unlimited', false);
end $$;
