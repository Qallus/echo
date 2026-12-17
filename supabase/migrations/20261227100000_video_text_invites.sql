-- Video: invite guests by text as well as email. Each texted guest gets
-- their own link (participant id + key, like emailed guests), so the
-- participant row keeps the number it went to. The table's existing grants
-- and RLS (only whoever runs the meeting adds guests) cover the new column.

alter table public.video_participants
  add column phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$');

comment on column public.video_participants.phone is 'E.164 number a guest was texted their invite link at.';
