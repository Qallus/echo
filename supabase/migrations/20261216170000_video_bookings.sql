-- Video step 7: "Redial video" for bookings. An appointment type can give
-- every booking its own Redial video room. The room's guest link becomes the
-- booking's location, so the reminder emails carry it. Canceling the
-- booking cancels the room.

alter table public.booking_types add column if not exists redial_video boolean not null default false;
grant select (redial_video), insert (redial_video), update (redial_video) on public.booking_types to authenticated;

alter table public.video_meetings add column if not exists booking_id uuid references public.bookings(id) on delete set null;
create unique index if not exists video_meetings_booking_key on public.video_meetings (booking_id) where booking_id is not null;

-- After a booking is made (website or dashboard): a room in the host's
-- Personal workspace, linked to the booking's contact.
create or replace function private.booking_video_room()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  t record; v_host uuid; v_ws uuid; v_code text;
begin
  if new.type_id is null then return new; end if;
  select bt.redial_video, bt.location, bt.host_id into t from public.booking_types bt where bt.id = new.type_id;
  if not coalesce(t.redial_video, false) or t.location <> 'video' then return new; end if;
  v_host := coalesce(new.host_id, t.host_id, (select s.user_id from public.platform_staff s where s.role = 'owner' order by s.created_at limit 1));
  if v_host is null then return new; end if;
  select w.id into v_ws from public.workspaces w where w.created_by = v_host and w.is_personal limit 1;
  if v_ws is null then return new; end if;
  insert into public.video_meetings (workspace_id, host_id, title, status, scheduled_start, scheduled_end, contact_id, deal_id, booking_id)
  values (v_ws, v_host, left(new.title, 200), 'scheduled', new.starts_at, new.ends_at, new.contact_id, new.deal_id, new.id)
  returning join_code into v_code;
  update public.bookings set location = 'https://redial.si/m/' || v_code where id = new.id;
  return new;
end $$;
revoke execute on function private.booking_video_room() from public;

create trigger bookings_video_room after insert on public.bookings
  for each row execute function private.booking_video_room();

-- A canceled or rescheduled booking moves its room along.
create or replace function private.booking_video_sync()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'canceled' then
    update public.video_meetings set status = 'canceled', updated_at = now() where booking_id = new.id and status = 'scheduled';
  elsif new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
    update public.video_meetings set scheduled_start = new.starts_at, scheduled_end = new.ends_at, updated_at = now() where booking_id = new.id and status = 'scheduled';
  end if;
  return new;
end $$;
revoke execute on function private.booking_video_sync() from public;

create trigger bookings_video_sync after update of status, starts_at, ends_at on public.bookings
  for each row execute function private.booking_video_sync();
