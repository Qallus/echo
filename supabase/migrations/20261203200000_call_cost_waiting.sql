-- Phone legs estimated because Twilio hadn't priced them yet are checked again
-- until it does (source "waiting"). Marks the ones already saved.
update public.redial_call_costs k set items = (
  select jsonb_agg(case when i ->> 'source' = 'estimate' and i ->> 'label' in
    ('Incoming call', 'Outgoing call', 'Forwarded to a phone', 'Rang a desk phone or browser', 'Call from a desk phone or browser', 'Assistant''s connection')
    then jsonb_set(i, '{source}', '"waiting"') else i end order by n)
  from jsonb_array_elements(k.items) with ordinality as t(i, n))
where k.items @> '[{"group": "phone", "source": "estimate"}]';
