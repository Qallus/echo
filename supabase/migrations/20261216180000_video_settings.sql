-- Video step 8: the "video" platform setting (open Video to users, people
-- per meeting, whether users may record). Everyone may read it (it decides
-- who sees Video); only staff with billing.manage change it. Additive
-- policies, like "design".

create policy settings_select_video on public.platform_settings for select using (key = 'video');
create policy settings_insert_video on public.platform_settings for insert
  with check (key = 'video' and (select private.staff_can('billing.manage')));
create policy settings_update_video on public.platform_settings for update
  using (key = 'video' and (select private.staff_can('billing.manage')))
  with check (key = 'video' and (select private.staff_can('billing.manage')));
