-- Follow up after silence: the owner's own words for the check-in and the
-- goodbye. Blank (null) keeps the assistant's own short wording.
alter table public.redial_lines
  add column if not exists silence_checkin text check (char_length(silence_checkin) <= 200),
  add column if not exists silence_goodbye text check (char_length(silence_goodbye) <= 200);

grant update (silence_checkin, silence_goodbye) on public.redial_lines to authenticated;
