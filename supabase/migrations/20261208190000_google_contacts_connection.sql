-- Contacts -> Import -> Google Contacts: read-only access to a person's
-- Google contacts is its own connection row (provider 'google_contacts',
-- scope contacts.readonly), separate from Calendar and Drive, so each can be
-- connected or disconnected alone. RLS on account_connections (owner only)
-- is unchanged.

alter table public.account_connections drop constraint account_connections_provider_check;
alter table public.account_connections add constraint account_connections_provider_check
  check (provider in ('google', 'microsoft', 'google_drive', 'google_contacts'));
