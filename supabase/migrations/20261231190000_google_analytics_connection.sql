-- Admin -> Analytics -> Connect with Google: a staff member signs in to
-- Google once with read-only Analytics and Search Console access, and the
-- GA4 and Search Console syncs use that sign-in. Stored like the other
-- Google connections (encrypted tokens, own row only under the existing
-- account_connections policies); the cron reads it with the service role.
alter table public.account_connections drop constraint account_connections_provider_check;
alter table public.account_connections add constraint account_connections_provider_check
  check (provider = any (array['google', 'microsoft', 'google_drive', 'google_contacts', 'google_analytics']));
