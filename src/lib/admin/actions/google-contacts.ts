"use server";

import { requireUser } from "@/lib/data";
import { crmGuard } from "@/lib/crm/scope";
import type { ImportRow } from "@/lib/crm/import-rows";
import { contactsConnection, readGoogleContacts } from "@/lib/google/contacts";
import { GoogleAuthError, revoke } from "@/lib/google/oauth";
import { createClient } from "@/lib/supabase/server";

// Contacts -> Import -> Google Contacts. Reads the signed-in person's own
// Google contacts for the review list; nothing is saved until they press
// Import (importContacts). Their own connection row, so RLS applies.

export type GoogleContactsResult =
  | { connected: false; error?: string }
  | { connected: true; email: string | null; rows: ImportRow[]; error?: string };

export async function loadGoogleContacts(): Promise<GoogleContactsResult> {
  await crmGuard("crm.manage");
  const user = await requireUser();
  const supabase = await createClient();
  const c = await contactsConnection(supabase, user.id);
  if (!c) return { connected: false };
  if (c.status === "error") return { connected: false, error: c.last_error ?? "Reconnect Google Contacts." };
  try {
    return { connected: true, email: c.account_email, rows: await readGoogleContacts(supabase, c) };
  } catch (e) {
    if (e instanceof GoogleAuthError && e.code === "invalid_grant") return { connected: false, error: "Google access was removed or expired. Connect again." };
    return { connected: true, email: c.account_email, rows: [], error: e instanceof Error ? e.message.slice(0, 300) : "Google Contacts didn't answer." };
  }
}

// Deletes Redial's stored keys. Google's revoke drops the whole grant, so it
// waits while Google Calendar or Drive is still connected.
export async function disconnectGoogleContacts(): Promise<{ ok?: string; error?: string }> {
  await crmGuard("crm.manage");
  const user = await requireUser();
  const supabase = await createClient();
  const c = await contactsConnection(supabase, user.id);
  if (!c) return { ok: "Google Contacts is disconnected." };
  const { count } = await supabase.from("account_connections").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).in("provider", ["google", "google_drive"]);
  if (!count) await revoke(c);
  const { error } = await supabase.from("account_connections").delete().eq("id", c.id);
  if (error) return { error: error.message };
  return { ok: "Google Contacts is disconnected. Contacts you imported stay in Redial." };
}
