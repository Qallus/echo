-- Design step 9: limits. One function reports what the caller needs to check
-- their Design allowance: their own designs and AI pictures (art and AI mockup
-- scenes), and this month's
-- total Design AI spend across the platform (one number, for the spend cap).
-- Nothing about other people is returned.

create or replace function public.design_usage()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_month timestamptz := date_trunc('month', now());
begin
  if v_user is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  return jsonb_build_object(
    'month_spend_cents', coalesce((select sum(cost_cents) from public.ai_usage where feature = 'design' and created_at >= v_month), 0),
    'my_pictures_month', (select count(*) from public.creative_assets where created_by = v_user and created_at >= v_month
                            and (kind = 'art' or (kind = 'mockup' and meta->>'role' = 'scene'))),
    'my_pictures_total', (select count(*) from public.creative_assets where created_by = v_user
                            and (kind = 'art' or (kind = 'mockup' and meta->>'role' = 'scene'))),
    'my_designs_total', (select count(*) from public.creatives where created_by = v_user)
  );
end $$;

revoke all on function public.design_usage() from public;
grant execute on function public.design_usage() to authenticated;

-- Speeds up the counts above.
create index if not exists creative_assets_created_by_kind_idx on public.creative_assets (created_by, kind, created_at);
create index if not exists ai_usage_feature_created_idx on public.ai_usage (feature, created_at);

-- Design limits (platform_settings "design"): everyone signed in reads them
-- (their allowance depends on them); billing managers change them.
create policy "settings_select_design" on public.platform_settings for select to authenticated
  using (key = 'design');
create policy "settings_insert_design" on public.platform_settings for insert to authenticated
  with check (key = 'design' and (select private.staff_can('billing.manage')));
create policy "settings_update_design" on public.platform_settings for update to authenticated
  using (key = 'design' and (select private.staff_can('billing.manage')))
  with check (key = 'design' and (select private.staff_can('billing.manage')));

notify pgrst, 'reload schema';
