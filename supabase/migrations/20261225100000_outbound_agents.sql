-- Outbound AI Voice Agents: a campaign is an agent with its own name, voice
-- and personality. Empty means the calling line's assistant settings.
alter table public.outbound_campaigns
  add column agent_name text check (agent_name is null or char_length(agent_name) between 1 and 40),
  add column voice text check (voice is null or voice in ('ara', 'eve', 'rex', 'sal', 'leo')),
  add column about text check (about is null or char_length(about) <= 2000);
