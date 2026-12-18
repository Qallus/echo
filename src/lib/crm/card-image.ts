import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// A scanned business card's photo, kept on the contact: the private
// contact-cards bucket at <workspace id or "staff">/<contact id>.jpg, with the
// path in crm_contacts.card_image. Storage RLS follows the contact's CRM
// (migration 20261231220000), so these use the signed-in person's client.

const BUCKET = "contact-cards";
const MAX = 1_500_000; // the data URL, as the browser sends it after shrinking

/** Stores the card photo for a new contact. Returns false if it couldn't be kept. */
export async function saveCardImage(db: SupabaseClient, contactId: string, workspaceId: string | null, dataUrl: string): Promise<boolean> {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m || dataUrl.length > MAX) return false;
  const path = `${workspaceId ?? "staff"}/${contactId}.jpg`;
  const up = await db.storage.from(BUCKET).upload(path, Buffer.from(m[1], "base64"), { contentType: "image/jpeg", upsert: true });
  if (up.error) { console.error("[card image]", up.error.message); return false; }
  const { error } = await db.from("crm_contacts").update({ card_image: path }).eq("id", contactId);
  if (error) { console.error("[card image]", error.message); return false; }
  return true;
}

/** A link to view the card photo for an hour. */
export async function cardImageUrl(db: SupabaseClient, path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const { data } = await db.storage.from(BUCKET).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/** Removes card photos of deleted contacts (best effort). */
export async function removeCardImages(db: SupabaseClient, paths: (string | null | undefined)[]) {
  const list = paths.filter((p): p is string => Boolean(p));
  if (!list.length) return;
  const { error } = await db.storage.from(BUCKET).remove(list);
  if (error) console.error("[card image]", error.message);
}
