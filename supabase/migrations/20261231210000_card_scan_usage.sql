-- Scanning a business card into a new contact is an AI call: log it as its
-- own feature so its cost shows separately in Admin -> AI usage.
alter table public.ai_usage drop constraint ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check
  check (feature in ('chat', 'summary', 'transcription', 'mcp', 'test', 'mirror', 'design', 'card_scan'));
