-- Supabase's default privileges gave visitors table rights on demo_calls.
-- RLS already blocked them; revoke anyway so the functions are the only way in.
revoke all on public.demo_calls from anon, authenticated;
grant select on public.demo_calls to authenticated;
