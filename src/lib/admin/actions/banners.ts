"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAudit } from "@/lib/admin/audit";
import { requireStaff } from "@/lib/admin/guard";
import { createClient } from "@/lib/supabase/server";

// Admin -> Communications -> Notifications: the site announcement bars.
// RLS (content.manage) is the real check; requireStaff gives a clear refusal.

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Colors look like #18181b.");
const BannerInput = z.object({
  message: z.string().trim().min(1, "Write the message.").max(200),
  link_text: z.string().trim().max(40).nullable(),
  link_url: z.string().trim().max(500).regex(/^(\/|https:\/\/)/, "Links start with / or https://").nullable(),
  bg_color: hex,
  text_color: hex,
  pages: z.array(z.string().regex(/^\/\S*$/)).max(30),
  starts_at: z.iso.datetime({ offset: true }).nullable(),
  ends_at: z.iso.datetime({ offset: true }).nullable(),
  active: z.boolean(),
  dismissible: z.boolean(),
});
export type BannerInput = z.infer<typeof BannerInput>;
type Result = { ok?: string; error?: string };

function done() {
  revalidatePath("/admin/communications");
  revalidatePath("/", "layout");
}

export async function saveBanner(id: string | null, input: BannerInput): Promise<Result> {
  await requireStaff("content.manage");
  const parsed = BannerInput.safeParse({ ...input, link_text: input.link_text || null, link_url: input.link_url || null });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the banner." };
  const b = parsed.data;
  if (Boolean(b.link_text) !== Boolean(b.link_url)) return { error: "Give the link both text and an address, or neither." };
  if (b.starts_at && b.ends_at && b.ends_at <= b.starts_at) return { error: "The end has to be after the start." };
  const db = await createClient();
  const q = id ? db.from("site_banners").update(b).eq("id", id).select("id").single() : db.from("site_banners").insert(b).select("id").single();
  const { data, error } = await q;
  if (error) return { error: error.message };
  await adminAudit(db, id ? "banner.update" : "banner.create", { type: "site_banner", id: data.id }, { message: b.message, active: b.active });
  done();
  return { ok: "Saved." };
}

export async function setBannerActive(id: string, active: boolean): Promise<Result> {
  await requireStaff("content.manage");
  const db = await createClient();
  const { error } = await db.from("site_banners").update({ active }).eq("id", id);
  if (error) return { error: error.message };
  await adminAudit(db, active ? "banner.on" : "banner.off", { type: "site_banner", id });
  done();
  return { ok: active ? "Turned on." : "Turned off." };
}

export async function deleteBanner(id: string): Promise<Result> {
  await requireStaff("content.manage");
  const db = await createClient();
  const { error } = await db.from("site_banners").delete().eq("id", id);
  if (error) return { error: error.message };
  await adminAudit(db, "banner.delete", { type: "site_banner", id });
  done();
  return { ok: "Deleted." };
}
