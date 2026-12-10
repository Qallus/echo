"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/admin/guard";
import { isUuid } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { business, type Biz } from "./create";
import { applyKit } from "./kit-look";
import { kitFor } from "./kits";
import type { Layout } from "./layout";
import { filesPrefix } from "./scope";

// Design step 10b: one design for many businesses. Each business gets its own
// copy of the design's current version, filled in for them. No AI: the
// picture is copied, not painted again. Staff only (the businesses are
// Redial's CRM, prospects and Lead Gen results); RLS checks again.
//   their_business  the copy becomes their ad: their name, brand kit (made
//                   from their website the first time) and contact line
//   pitch           Redial's ad stays Redial's, with their name on it

export type BulkMode = "their_business" | "pitch";
type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const host = (w: string | null) => { try { return w ? new URL(w).hostname.replace(/^www\./, "") : null; } catch { return null; } };
const swap = (text: string, from: string | null, to: string) =>
  from && from.length > 1 ? text.replace(new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), to) : text;

// The words for this business, keeping each field's length limit.
function fillText(layout: Layout, biz: Biz, from: string | null, mode: BulkMode): Layout["text"] {
  const t = layout.text;
  if (mode === "pitch") {
    const sub = t.subhead ? `${biz.name}: ${t.subhead}` : `Made for ${biz.name}`;
    return { ...t, subhead: sub.slice(0, 90) };
  }
  const contact = [biz.phone, host(biz.website) ?? biz.address].filter(Boolean).join(" · ");
  return {
    brand: biz.name.slice(0, 40),
    headline: swap(t.headline, from, biz.name).slice(0, 48),
    subhead: swap(t.subhead, from, biz.name).slice(0, 90),
    cta: t.cta,
    footer: (t.footer ? contact || swap(t.footer, from, biz.name) : "").slice(0, 60),
  };
}

/** Makes one business's copy of a design. The page calls it for each business
 *  picked (a few at a time) so it can show progress. */
export async function copyForBusiness(creativeId: string, businessKey: string, mode: BulkMode): Promise<Result<{ id: string; title: string }>> {
  await requireStaff("crm.manage");
  try {
    if (!isUuid(creativeId) || (mode !== "their_business" && mode !== "pitch")) return { ok: false, error: "Not found." };
    const db = await createClient();
    const { data: c } = await db.from("creatives")
      .select("id, workspace_id, title, type, goal, sizes, prompt, brief, tags, current_version_id, brand_kit_id").eq("id", creativeId).maybeSingle();
    if (!c?.current_version_id) return { ok: false, error: "Save the design first." };
    const { data: v } = await db.from("creative_versions").select("layout, art").eq("id", c.current_version_id).maybeSingle();
    if (!v) return { ok: false, error: "Save the design first." };
    const biz = await business(db, businessKey);
    if (!biz) return { ok: false, error: "That business wasn't found." };

    const brief = (c.brief ?? {}) as Record<string, unknown> & { business?: { name?: string } | null };
    // The name to swap out: only when the design was made for another business
    // (never "Redial" in Redial's own ads, which would change what it says).
    const from = c.goal === "their_business" ? brief.business?.name ?? (v.layout as Layout).text.brand ?? null : null;
    let layout = v.layout as Layout;
    let kitId: string | null = c.brand_kit_id;
    if (mode === "their_business") {
      const kit = await kitFor(db, biz);
      kitId = kit.id;
      layout = applyKit(layout, kit);
      // Their logo or none (never the original business's logo).
      if (!kit.logo_path) layout = { ...layout, logo: null };
    }
    layout = { ...layout, text: fillText(layout, biz, from, mode) };

    const title = `${c.title} · ${biz.name}`.slice(0, 160);
    const { data: copy, error } = await db.from("creatives").insert({
      workspace_id: c.workspace_id, title, type: c.type, sizes: c.sizes, prompt: c.prompt,
      goal: mode === "pitch" ? "pitch_redial" : "their_business", source: "prompt",
      contact_id: biz.contactId, brand_kit_id: kitId,
      tags: [...new Set([...((c.tags as string[]) ?? []), "bulk"])].slice(0, 20),
      brief: { ...brief, logo: layout.logo ?? null, business: { name: biz.name, website: biz.website, key: businessKey }, copyOf: c.id },
    }).select("id").single();
    if (error) throw new Error(error.message);

    // Its own copy of the picture, so deleting either design never breaks the other.
    const art = (v.art ?? {}) as { path?: string | null; prompt?: string; provider?: string; model?: string };
    let path = art.path ?? null;
    if (path) {
      const to = `${filesPrefix(c.workspace_id)}/${copy.id}/${path.split("/").pop()}`;
      const { error: cp } = await db.storage.from("creatives").copy(path, to);
      if (!cp) path = to;
    }
    const { data: version, error: vErr } = await db.from("creative_versions")
      .insert({ creative_id: copy.id, label: `For ${biz.name}`.slice(0, 120), layout, art: { ...art, path } }).select("id").single();
    if (vErr) throw new Error(vErr.message);
    if (path) await db.from("creative_assets").insert({ creative_id: copy.id, version_id: version.id, kind: "art", path, mime: path.endsWith(".jpg") ? "image/jpeg" : path.endsWith(".webp") ? "image/webp" : "image/png" });
    const { error: upErr } = await db.from("creatives").update({ current_version_id: version.id, cover_path: path }).eq("id", copy.id);
    if (upErr) throw new Error(upErr.message);
    return { ok: true, data: { id: copy.id, title } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
  }
}

/** Refreshes the Library once a batch is done. */
export async function bulkDone(): Promise<void> {
  await requireStaff("crm.view");
  revalidatePath("/design");
}
