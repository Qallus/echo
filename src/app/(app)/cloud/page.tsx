import { requireUser } from "@/lib/data";
import { driveConnection, driveFile, driveToken, listDrive, type DriveFile } from "@/lib/google/drive";
import { googleKeys } from "@/lib/google/oauth";
import { createClient } from "@/lib/supabase/server";
import { CloudFiles } from "./cloud-files";
import { DriveCard, type DriveState } from "./drive-card";

export const metadata = { title: "Cloud · Redial" };

const ERRORS: Record<string, string> = {
  drive_denied: "Google Drive wasn't connected because the permission screen was closed or declined.",
  drive_state: "That sign-in link expired. Click Connect Google Drive again.",
  drive_failed: "Google Drive couldn't be connected. Try again in a minute.",
  drive_not_configured: "Google Drive isn't available yet.",
};

// File Manager -> Cloud: the person's Google Drive (more clouds later).
export default async function CloudPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string; folder?: string }> }) {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ connected, error, folder: folderId }, keys, { data: row }] = await Promise.all([
    searchParams, googleKeys(),
    supabase.from("account_connections").select("account_email, status, last_error").eq("user_id", user.id).eq("provider", "google_drive").maybeSingle(),
  ]);
  const state: DriveState = row ? { connected: true, email: row.account_email, status: row.status, lastError: row.last_error } : { connected: false };

  // The files, once Drive is connected (a folder's contents with ?folder=).
  let listing: { files: DriveFile[]; more: boolean; folder: { id: string; name: string } | null } | null = null;
  let listError: string | null = null;
  if (row?.status === "active") {
    try {
      const c = await driveConnection(supabase, user.id);
      const token = await driveToken(supabase, c!);
      const id = folderId && /^[\w-]{10,200}$/.test(folderId) ? folderId : undefined;
      const [{ files, more }, f] = await Promise.all([listDrive(token, id), id ? driveFile(token, id) : null]);
      listing = { files, more, folder: f ? { id: f.id, name: f.name } : null };
    } catch (e) {
      listError = e instanceof Error ? e.message : "Google Drive didn't answer.";
    }
  }

  return (
    <div className="w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Cloud</h1>
        <p className="text-sm text-muted-foreground">Your cloud storage, next to your recordings. Google Drive first.</p>
      </div>
      {connected === "drive" && <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">Google Drive is connected.</p>}
      {error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{ERRORS[error] ?? "Something went wrong."}</p>}
      <DriveCard state={state} available={Boolean(keys)} />
      {listError && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{listError}</p>}
      {listing && <CloudFiles files={listing.files} more={listing.more} folder={listing.folder} />}
    </div>
  );
}
