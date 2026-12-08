-- File Manager -> Cloud: a person's Google Drive is its own connection row
-- (provider 'google_drive', scope drive.file), separate from Google Calendar,
-- so connecting Drive never turns on calendar sync and either can be
-- disconnected alone. RLS on account_connections (owner only) is unchanged.

alter table public.account_connections drop constraint account_connections_provider_check;
alter table public.account_connections add constraint account_connections_provider_check
  check (provider in ('google', 'microsoft', 'google_drive'));
