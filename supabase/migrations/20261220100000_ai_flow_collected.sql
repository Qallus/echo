-- AI collect (call trees): the details the AI gathered from the caller, held
-- until the call returns to the call tree (then copied into the run's vars
-- and cleared). Written only by the voice gateway's signed result webhook.
alter table public.redial_calls
  add column if not exists flow_collected jsonb check (flow_collected is null or (jsonb_typeof(flow_collected) = 'object' and pg_column_size(flow_collected) < 8192));
