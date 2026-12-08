-- Calendar sync safety (after the duplicate incident of Nov 24 - Dec 5).
-- 1. account_connections.sync_lock_until: one sync per connection at a time.
--    A run claims the lock with a conditional update; it expires after five
--    minutes in case a run dies without releasing it.
-- 2. calendar_events.source: where an event came from. 'redial' (made in
--    Redial: by hand, a booking or a recording), 'google' or 'microsoft'
--    (brought in by a sync). Only Redial-made events are ever created in a
--    provider, so an event that lost its link is never copied back out, and
--    Google events never go to Outlook (or the other way).
-- 3. Fix: Cloud's "Save to" folder (root_folder_id) was readable but not
--    writable by its owner. RLS on account_connections (owner only) is unchanged.

alter table public.account_connections add column if not exists sync_lock_until timestamptz;
comment on column public.account_connections.sync_lock_until is 'A calendar sync is running until this time (or until it releases the lock).';

alter table public.calendar_events add column if not exists source text not null default 'redial'
  check (source in ('redial', 'google', 'microsoft'));
comment on column public.calendar_events.source is 'Where the event came from: made in Redial, or brought in from Google or Outlook.';

-- Existing synced events: plain events linked to a provider connection came
-- from that provider (Redial-made ones are bookings, appointments or tied to
-- a recording).
update public.calendar_events e set source = a.provider
from public.calendar_sync_links l
join public.account_connections a on a.id = l.connection_id
where l.event_id = e.id and e.kind = 'event' and e.recording_id is null
  and a.provider in ('google', 'microsoft') and e.source = 'redial';

grant update (sync_lock_until, root_folder_id) on public.account_connections to authenticated;
