"use server";

import { revalidatePath } from "next/cache";
import { isUuid, listWorkspaces, requireUser } from "@/lib/data";
import type { SyncOptions, SyncResult } from "@/lib/calendar/sync-shared";
import { syncGoogleCalendar } from "@/lib/google/calendar-sync";
import { revoke, CONNECTION_COLS, type Connection } from "@/lib/google/oauth";
import { msRemoveAddedEvents, syncOutlookCalendar } from "@/lib/microsoft/calendar-sync";
import { createClient } from "@/lib/supabase/server";

// Settings -> Connected accounts, for Google and Outlook calendars: sync now,
// pick the Redial calendar to sync, and disconnect (deletes the stored tokens;
// Google's grant is also revoked, Microsoft has no revoke call for personal
// accounts so the card links to its access page).

export type CalendarProvider = "google" | "microsoft";
const NAME: Record<CalendarProvider, string> = { google: "Google", microsoft: "Outlook" };
const isProvider = (p: string): p is CalendarProvider => p === "google" || p === "microsoft";

const syncWith = (p: CalendarProvider, db: Awaited<ReturnType<typeof createClient>>, userId: string, opt?: SyncOptions) =>
  p === "google" ? syncGoogleCalendar(db, userId, opt) : syncOutlookCalendar(db, userId, opt);

// mode "preview": a dry run (counts only, nothing changes). "force": past the
// 50-new-events safety stop, after the person has checked the preview.
export async function syncCalendarNow(provider: CalendarProvider, mode?: "preview" | "force"): Promise<SyncResult> {
  const user = await requireUser();
  if (!isProvider(provider)) return { pushed: 0, pulled: 0, removed: 0, error: "Unknown calendar." };
  const res = await syncWith(provider, await createClient(), user.id, { dryRun: mode === "preview", force: mode === "force" });
  revalidatePath("/calendar");
  revalidatePath("/settings/connections");
  return res;
}

// Sync each connected calendar quietly when the calendar opens, at most every two minutes.
export async function syncCalendarsIfStale(): Promise<{ changed: boolean }> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("account_connections").select("provider, status, last_synced_at, workspace_id").eq("user_id", user.id);
  let changed = false;
  for (const c of data ?? []) {
    if (!isProvider(c.provider) || c.status !== "active" || !c.workspace_id) continue;
    if (c.last_synced_at && Date.now() - Date.parse(c.last_synced_at) < 120_000) continue;
    const res = await syncWith(c.provider, supabase, user.id);
    if (res.pulled + res.removed > 0) changed = true;
  }
  if (changed) revalidatePath("/calendar");
  return { changed };
}

export async function setCalendarWorkspace(provider: CalendarProvider, workspaceId: string): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  if (!isProvider(provider)) return { error: "Unknown calendar." };
  if (!isUuid(workspaceId) || !(await listWorkspaces()).some((w) => w.id === workspaceId)) return { error: "Pick one of your workspaces." };
  const supabase = await createClient();
  const { data: conn } = await supabase.from("account_connections").select("id, workspace_id").eq("user_id", user.id).eq("provider", provider).maybeSingle();
  if (!conn) return { error: `${NAME[provider]} isn't connected.` };
  if (conn.workspace_id === workspaceId) return { ok: "Saved." };
  // A different Redial calendar: forget the old pairings and sync from scratch.
  const { error: unlinkError } = await supabase.from("calendar_sync_links").delete().eq("connection_id", conn.id);
  if (unlinkError) return { error: unlinkError.message };
  const { error } = await supabase.from("account_connections").update({ workspace_id: workspaceId, sync_token: null }).eq("id", conn.id);
  if (error) return { error: error.message };
  const res = await syncWith(provider, supabase, user.id);
  revalidatePath("/settings/connections");
  revalidatePath("/calendar");
  return res.error ? { error: res.error } : { ok: "Saved and synced." };
}

export async function disconnectCalendar(provider: CalendarProvider): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  if (!isProvider(provider)) return { error: "Unknown calendar." };
  const supabase = await createClient();
  const { data } = await supabase.from("account_connections").select(CONNECTION_COLS).eq("user_id", user.id).eq("provider", provider).maybeSingle();
  if (!data) return { ok: `${NAME[provider]} is disconnected.` };
  // Google's revoke drops the whole grant, so it waits while Drive (Cloud) is still connected.
  if (provider === "google") {
    const { count } = await supabase.from("account_connections").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("provider", "google_drive");
    if (!count) await revoke(data as Connection);
  }
  const { error } = await supabase.from("account_connections").delete().eq("id", data.id);
  if (error) return { error: error.message };
  revalidatePath("/settings/connections");
  revalidatePath("/calendar");
  return { ok: `${NAME[provider]} is disconnected. Events already synced stay in both calendars.` };
}

// Outlook card -> Remove events Redial added: deletes from Outlook only the
// events Redial created there (checked with Microsoft first). Redial's own
// calendar and events that came from Outlook stay.
export async function removeOutlookAdditions(): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  const r = await msRemoveAddedEvents(await createClient(), user.id);
  revalidatePath("/settings/connections");
  if (r.error) return { error: r.removed ? `Removed ${r.removed} events, then stopped: ${r.error}` : r.error };
  return { ok: `Removed ${r.removed} event${r.removed === 1 ? "" : "s"} Redial had added to Outlook.${r.kept ? ` ${r.kept} were left (your own events, or Outlook was busy; try again for those).` : ""}` };
}
