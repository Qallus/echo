-- Recording Studio → Sound System: beats and sound effects live in the
-- library next to greetings. Two new kinds (music, sound_effect), a new
-- source (beat: made in the Drum Machine), and the beat's pattern so it can
-- be reopened and edited. Policies and grants are unchanged (insert is
-- granted on the whole table; a saved beat is never edited in place).

alter table public.studio_audio drop constraint studio_audio_kind_check;
alter table public.studio_audio add constraint studio_audio_kind_check
  check (kind in ('greeting', 'extension', 'ivr', 'hold', 'voicemail', 'music', 'sound_effect', 'other'));

alter table public.studio_audio drop constraint studio_audio_source_check;
alter table public.studio_audio add constraint studio_audio_source_check
  check (source in ('record', 'upload', 'ai', 'mix', 'beat'));

alter table public.studio_audio add column pattern jsonb
  check (pattern is null or (jsonb_typeof(pattern) = 'object' and pg_column_size(pattern) <= 20000));
