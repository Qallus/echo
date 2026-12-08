"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/data";
import { createDriveFolder, driveConnection, driveToken, pickerKeys, redialFolder, setSaveTo } from "@/lib/google/drive";
import { CONNECTION_COLS, revoke, type Connection } from "@/lib/google/oauth";
import { createClient } from "@/lib/supabase/server";

// File Manager -> Cloud: disconnect Google Drive. Deletes Redial's stored
// keys; files stay in Drive. Google's revoke drops the whole grant, so it
// waits while Google Calendar is still connected.
export async function disconnectDrive(): Promise<{ ok?: string; error?: string }> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("account_connections").select(CONNECTION_COLS).eq("user_id", user.id).eq("provider", "google_drive").maybeSingle();
  if (!data) return { ok: "Google Drive is disconnected." };
  const { count } = await supabase.from("account_connections").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("provider", "google");
  if (!count) await revoke(data as Connection);
  const { error } = await supabase.from("account_connections").delete().eq("id", data.id);
  if (error) return { error: error.message };
  revalidatePath("/cloud");
  return { ok: "Google Drive is disconnected. Your files stay in Drive." };
}

// ---------------------------------------------------------------------------
// Files. The browser talks to Google directly for uploads and the picker, with
// the person's own short-lived Drive token (drive.file only).
// ---------------------------------------------------------------------------
type Fail = { error: string };
const failed = (e: unknown): Fail => ({ error: e instanceof Error ? e.message.slice(0, 300) : "Google Drive didn't answer." });

async function drive() {
  const user = await requireUser();
  const supabase = await createClient();
  const c = await driveConnection(supabase, user.id);
  if (!c) throw new Error("Connect Google Drive first.");
  const token = await driveToken(supabase, c);
  return { token, root: () => redialFolder(supabase, c, token), saveTo: (id: string | null) => setSaveTo(supabase, c, token, id) };
}

// Where an upload goes: the open folder, or the "Redial" folder at the top.
export async function driveUploadTarget(folderId?: string): Promise<{ token: string; folderId: string } | Fail> {
  try {
    const { token, root } = await drive();
    return { token, folderId: folderId && /^[\w-]{10,200}$/.test(folderId) ? folderId : await root() };
  } catch (e) { return failed(e); }
}

export async function drivePicker(): Promise<{ token: string; apiKey: string; appId: string } | Fail> {
  try {
    const keys = await pickerKeys();
    if (!keys) return { error: "Add from Drive isn't set up yet (Picker key in Admin -> Integrations)." };
    const { token } = await drive();
    return { token, ...keys };
  } catch (e) { return failed(e); }
}

export async function newDriveFolder(name: string, parentId?: string): Promise<{ ok?: string; error?: string }> {
  const clean = name.trim().slice(0, 200);
  if (!clean) return { error: "Give the folder a name." };
  try {
    const { token, root } = await drive();
    await createDriveFolder(token, clean, parentId && /^[\w-]{10,200}$/.test(parentId) ? parentId : await root());
    revalidatePath("/cloud");
    return { ok: `Folder "${clean}" created.` };
  } catch (e) { return failed(e); }
}

// Save to: new files and folders made at the top of Cloud go to this folder
// (picked in Google's picker; My Drive or a Shared Drive). null = the Redial folder.
export async function setDriveSaveTo(folderId: string | null): Promise<{ ok?: string; error?: string }> {
  if (folderId !== null && !/^[\w-]{10,200}$/.test(folderId)) return { error: "Pick a folder." };
  try {
    const { saveTo } = await drive();
    await saveTo(folderId);
    revalidatePath("/cloud");
    return { ok: folderId ? "New files will be saved to that folder." : "New files will be saved to the Redial folder." };
  } catch (e) { return failed(e); }
}
