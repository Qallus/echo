-- Two privacy fixes found by the customer privacy test.
-- 1. Settings: customers read only the settings their dashboard uses; the
--    rest (text markup, staff security, research, digests) are for staff.
-- 2. Live Agent profiles: staff notes and account details are no longer
--    readable by the public. An agent reads their own staff note through
--    my_live_agent_note(). Deploy the app code first: it stops asking for
--    the hidden columns.

drop policy "settings_select" on public.platform_settings;
create policy "settings_select" on public.platform_settings for select to authenticated
  using (
    key in ('ai', 'billing', 'booking_availability', 'crm_stages', 'organization', 'tracking_tags', 'transcription')
    or (select private.staff_can('settings.manage') or private.staff_can('billing.view') or private.staff_can('crm.view')
            or private.staff_can('analytics.view') or private.staff_can('staff.manage') or private.staff_can('audit.view'))
  );

revoke select on public.live_agents from anon, authenticated;
grant select (id, handle, display_name, headline, bio, city, region, time_zone, geo_lat, geo_lng, years_experience, languages, industries,
  skills, equipment, workspace, experience, per_minute_cents, hourly_cents, retainer_cents, retainer_hours, availability, available_now,
  avatar_url, is_demo, indexable, rating, review_count, engagement_count, reply_minutes, badges, status, created_at) on public.live_agents to anon;
grant select (id, user_id, handle, display_name, headline, bio, city, region, time_zone, geo_lat, geo_lng, years_experience, languages, industries,
  skills, equipment, workspace, experience, per_minute_cents, hourly_cents, retainer_cents, retainer_hours, availability, available_now,
  avatar_url, is_demo, indexable, rating, review_count, engagement_count, reply_minutes, badges, status, setup_step, submitted_at, approved_at,
  created_at, updated_at) on public.live_agents to authenticated;

create function public.my_live_agent_note() returns text
language sql stable security definer set search_path = '' as $$
  select a.review_note from public.live_agents a where a.user_id = (select auth.uid()) limit 1;
$$;
revoke execute on function public.my_live_agent_note() from public, anon;
grant execute on function public.my_live_agent_note() to authenticated;

notify pgrst, 'reload schema';
