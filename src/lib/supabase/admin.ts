import "server-only";
import { createClient } from "@supabase/supabase-js";

// Service-role client: bypasses RLS. Only for:
// - routes the database or a provider calls with no user session (e.g.
//   /api/notifications/deliver), after verifying the caller's secret;
// - Super Admin auth operations in src/lib/admin/actions/ (invite, ban, delete
//   an account and its stored files), after requireStaff() and a staff-checked
//   database call that writes the audit log;
// - the REST API (/api/v1, src/lib/api/v1.ts), after a workspace API key is
//   matched by its hash; every query there is filtered to the key's workspace
//   (and calls to lines owned by the key's maker).
// Never import it anywhere else.
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
