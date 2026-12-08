"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/data";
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
