-- The AI Call Assistant's Configuration and Speech settings (Agents → AI
-- Agents → Your AI Call Assistant). All optional, with defaults that keep
-- today's behavior. Owners update them under the existing row policy.

alter table public.redial_lines
  add column guardrails text[] not null default '{}',
  add column own_rules text,
  add column know_caller_number boolean not null default true,
  add column interrupt_greeting boolean not null default true,
  add column silence_followup boolean not null default false,
  add column language text not null default 'auto',
  add column speech_pace text not null default 'normal',
  add column keyterms text,
  add column pronunciations jsonb not null default '[]'::jsonb;

alter table public.redial_lines
  add constraint redial_lines_guardrails_check check (cardinality(guardrails) <= 20),
  add constraint redial_lines_own_rules_check check (own_rules is null or char_length(own_rules) <= 2000),
  add constraint redial_lines_language_check check (language in ('auto', 'en', 'es', 'fr', 'de', 'it', 'pt', 'zh', 'ja', 'ko', 'vi', 'tl', 'ar', 'hi', 'ru')),
  add constraint redial_lines_speech_pace_check check (speech_pace in ('slower', 'normal', 'faster')),
  add constraint redial_lines_keyterms_check check (keyterms is null or char_length(keyterms) <= 1000),
  add constraint redial_lines_pronunciations_check check (jsonb_typeof(pronunciations) = 'array' and jsonb_array_length(pronunciations) <= 30);

grant update (guardrails, own_rules, know_caller_number, interrupt_greeting, silence_followup, language, speech_pace, keyterms, pronunciations)
  on public.redial_lines to authenticated;
