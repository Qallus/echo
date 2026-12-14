-- Call tree outputs can be camelCase (e.g. "noMatch" on AI transfer), so the
-- AI's chosen path allows capitals too.
alter table public.redial_calls drop constraint if exists redial_calls_flow_route_check;
alter table public.redial_calls
  add constraint redial_calls_flow_route_check check (flow_route ~ '^[a-zA-Z][a-zA-Z0-9_]{0,39}$');
