-- Missed-call text back.
-- When a Redial line misses a call (nobody answered, or the caller left a
-- voicemail), Redial can text the caller once from the line's own number.
-- The caller can reply, or reply CALL to ask for a call back.
--
-- * redial_lines.text_back / text_back_message: the owner's setting.
-- * redial_calls.text_back_at / text_back_note: when it went out, or why not.
--   Set only by the signed Twilio status webhook (service role).

alter table public.redial_lines
  add column if not exists text_back boolean not null default false,
  add column if not exists text_back_message text check (char_length(text_back_message) <= 320);

grant update (text_back, text_back_message) on public.redial_lines to authenticated;

alter table public.redial_calls
  add column if not exists text_back_at timestamptz,
  add column if not exists text_back_note text check (char_length(text_back_note) <= 200);

grant select (text_back_at, text_back_note) on public.redial_calls to authenticated;

-- The once-a-day check per caller looks up recent text backs on a line.
create index if not exists redial_calls_text_back_idx
  on public.redial_calls (line_id, from_number, text_back_at desc) where text_back_at is not null;
