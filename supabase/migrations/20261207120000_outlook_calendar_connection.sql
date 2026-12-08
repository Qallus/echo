-- Connect Outlook: account_connections now accepts Microsoft as well as
-- Google (one row per person per provider, so both can be connected).
--
-- calendar_sync_links is reused as is: for a Microsoft connection,
-- google_event_id holds the Outlook event ID and google_updated its
-- lastModifiedDateTime. Links belong to one connection, so the two providers
-- never mix.
--
-- sync_token holds Microsoft Graph's delta link (a full URL), which can be
-- longer than Google's sync token, so its limit goes from 2000 to 8000.
--
-- RLS and grants are unchanged: each person reads and changes only their own
-- connection and its links.

alter table public.account_connections drop constraint account_connections_provider_check;
alter table public.account_connections add constraint account_connections_provider_check
  check (provider in ('google', 'microsoft'));

alter table public.account_connections drop constraint account_connections_sync_token_check;
alter table public.account_connections add constraint account_connections_sync_token_check
  check (char_length(sync_token) <= 8000);

notify pgrst, 'reload schema';
