"use server";

import { adminAudit } from "@/lib/admin/audit";
import { cardImageUrl, removeCardImages } from "@/lib/crm/card-image";
import { crmGuard, revalidateCrm } from "@/lib/crm/scope";
import { isUuid } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

// A contact's saved business card photo, for the Edit contact form and the
// contact page (RLS decides whose contacts and files these reach).

/** A link to view the contact's card photo for an hour, or null. */
export async function cardPhotoLink(contactId: string): Promise<string | null> {
  await crmGuard("crm.view");
  if (!isUuid(contactId)) return null;
  const db = await createClient();
  const { data } = await db.from("crm_contacts").select("card_image").eq("id", contactId).maybeSingle();
  return cardImageUrl(db, data?.card_image);
}

/** Removes the contact's card photo (the file and the link to it). */
export async function removeCardPhoto(contactId: string): Promise<{ ok?: string; error?: string }> {
  await crmGuard("crm.manage");
  if (!isUuid(contactId)) return { error: "Not found." };
  const db = await createClient();
  const { data, error } = await db.from("crm_contacts").select("card_image").eq("id", contactId).maybeSingle();
  if (error || !data) return { error: error?.message ?? "Not found." };
  if (!data.card_image) return { ok: "No card photo to remove." };
  const upd = await db.from("crm_contacts").update({ card_image: null }).eq("id", contactId);
  if (upd.error) return { error: upd.error.message };
  await removeCardImages(db, [data.card_image]);
  await adminAudit(db, "crm.contact.card_removed", { type: "crm_contact", id: contactId }, {});
  revalidateCrm(`/admin/contacts/${contactId}`);
  return { ok: "Card photo removed." };
}
