-- AI Voice Agents, steps 4b-4d: the dialer and bulk adds.
--
-- The dialer (/api/cron/outbound, service role, every minute) claims the
-- people who are due in a running agent. Claiming flips them to 'calling'
-- in one statement with skip locked, so two runs never call the same person.
-- Only the service role may run it.

create or replace function public.outbound_claim_targets(p_campaign uuid, p_limit int)
returns setof public.outbound_targets
language sql volatile security invoker set search_path = '' as $$
  update public.outbound_targets t
     set status = 'calling', attempts = t.attempts + 1
   where t.id in (
     select q.id from public.outbound_targets q
      where q.campaign_id = p_campaign and q.status = 'queued'
        and (q.next_attempt_at is null or q.next_attempt_at <= now())
      order by q.next_attempt_at nulls first, q.created_at
      limit greatest(0, least(p_limit, 50))
      for update skip locked)
  returning t.*;
$$;
revoke all on function public.outbound_claim_targets(uuid, int) from public, anon, authenticated;
grant execute on function public.outbound_claim_targets(uuid, int) to service_role;

-- People added in bulk come with a consent statement the user ticked; it's
-- saved per number in call_consents (source 'prior_consent'). Mark where
-- each person came from, for the People tab.
alter table public.outbound_targets
  add column added_via text check (added_via is null or added_via in ('crm', 'import', 'paste', 'single'));

-- Due people per running agent (the dialer's query).
create index if not exists outbound_targets_calling_idx on public.outbound_targets (campaign_id, updated_at) where status = 'calling';

-- When the dialer last placed a call to each person: calls per hour, and one
-- AI call per person across agents (unanswered calls have no redial_calls row).
alter table public.outbound_targets add column last_dialed_at timestamptz;
create index outbound_targets_dialed_idx on public.outbound_targets (campaign_id, last_dialed_at) where last_dialed_at is not null;
create index outbound_targets_phone_dialed_idx on public.outbound_targets (phone, last_dialed_at) where last_dialed_at is not null;

-- An agent's Calls tab reads its calls (column grants; the call's own RLS
-- policy still decides which rows each person sees).
grant select (campaign_id, target_id, outcome) on public.redial_calls to authenticated;
