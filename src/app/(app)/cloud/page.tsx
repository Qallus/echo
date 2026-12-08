import { requireUser } from "@/lib/data";
import { googleKeys } from "@/lib/google/oauth";
import { createClient } from "@/lib/supabase/server";
import { DriveCard, type DriveState } from "./drive-card";

export const metadata = { title: "Cloud · Redial" };

const ERRORS: Record<string, string> = {
  drive_denied: "Google Drive wasn't connected because the permission screen was closed or declined.",
  drive_state: "That sign-in link expired. Click Connect Google Drive again.",
  drive_failed: "Google Drive couldn't be connected. Try again in a minute.",
  drive_not_configured: "Google Drive isn't available yet.",
};

// File Manager -> Cloud: the person's Google Drive (more clouds later).
export default async function CloudPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ connected, error }, keys, { data: row }] = await Promise.all([
    searchParams, googleKeys(),
    supabase.from("account_connections").select("account_email, status, last_error").eq("user_id", user.id).eq("provider", "google_drive").maybeSingle(),
  ]);
  const state: DriveState = row ? { connected: true, email: row.account_email, status: row.status, lastError: row.last_error } : { connected: false };

  return (
    <div className="w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Cloud</h1>
        <p className="text-sm text-muted-foreground">Your cloud storage, next to your recordings. Google Drive first.</p>
      </div>
      {connected === "drive" && <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">Google Drive is connected.</p>}
      {error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{ERRORS[error] ?? "Something went wrong."}</p>}
      <DriveCard state={state} available={Boolean(keys)} />
    </div>
  );
}
