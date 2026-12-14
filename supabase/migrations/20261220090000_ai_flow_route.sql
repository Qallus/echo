-- AI steps in a call tree can send the call on: the path the AI chose (an
-- intent's output, or "handoff"). Written only by the voice gateway's signed
-- result webhook; read and cleared when the call returns to the call tree.
alter table public.redial_calls
  add column if not exists flow_route text check (flow_route ~ '^[a-z][a-z0-9_]{0,39}$');
