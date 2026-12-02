-- Tracking tags (Admin -> Settings -> Tracking tags): Google Analytics, Tag
-- Manager, Google Ads, Meta, LinkedIn, TikTok, X, Pinterest and Microsoft
-- Ads IDs, saved in platform_settings 'tracking_tags'. The IDs are public by
-- nature (they appear in every page's HTML), so signed-out visitors read
-- them through public_tracking_tags(), which returns that one key only.
-- Staff with settings.manage change them; the action writes the audit log.

create policy "settings_insert_tracking_tags" on public.platform_settings for insert to authenticated
  with check (key = 'tracking_tags' and (select private.staff_can('settings.manage')));
create policy "settings_update_tracking_tags" on public.platform_settings for update to authenticated
  using (key = 'tracking_tags' and (select private.staff_can('settings.manage')))
  with check (key = 'tracking_tags' and (select private.staff_can('settings.manage')));

create function public.public_tracking_tags() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.platform_settings where key = 'tracking_tags'), '{}'::jsonb);
$$;
revoke all on function public.public_tracking_tags() from public;
grant execute on function public.public_tracking_tags() to anon, authenticated;

notify pgrst, 'reload schema';
