-- What a call costs Redial is for staff (redial_call_costs). Customers no
-- longer read it. Run after the code that stops selecting cost_cents is live.
revoke select (cost_cents) on public.redial_calls from authenticated;
