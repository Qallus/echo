"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminAudit } from "@/lib/admin/audit";
import { sendText } from "@/lib/admin/actions/comms-phone";
import { requireStaff } from "@/lib/admin/guard";
import { createBlock, defaultSchema, type EmailBlock, type EmailSchema, schemaToHtml, schemaToText } from "@/lib/comms/blocks";
import { saveTemplateRow } from "@/lib/comms/email";
import { contactRecipients, sendToRecipients } from "@/lib/comms/send";
import { isUuid } from "@/lib/data";
import { siteUrl } from "@/lib/notify/senders";
import { savePost } from "@/lib/social/posts";
import { createClient } from "@/lib/supabase/server";
import { drawDesign } from "./draw";
import type { Layout } from "./layout";
import { sizeById } from "./sizes";

// Design step 7: sending a design out. Designs stay private; the first time a
// size is shared, a PNG copy goes to the public 'creative-share' bucket (one
// per version and size, reused after that). Drafts (social, email) need only
// the design; anything that reaches a person or the public (text, sample
// email, live landing page) needs an approved design.

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : String(e || "Something went wrong.") });
const BUCKET = "creative-share";
const clip = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

type Design = { id: string; title: string; status: string; sizes: string[]; current_version_id: string | null; contact_id: string | null };

async function design(db: SupabaseClient, id: string): Promise<Design> {
  if (!isUuid(id)) throw new Error("Design not found.");
  const { data } = await db.from("creatives").select("id, title, status, sizes, current_version_id, contact_id").eq("id", id).maybeSingle();
  if (!data) throw new Error("Design not found.");
  if (!data.current_version_id) throw new Error("Save the design first.");
  return data as Design;
}

const needApproved = (d: Design) => { if (d.status !== "approved" && d.status !== "sent") throw new Error("Approve the design first. Only approved designs go out to people."); };

/** The public URL of the design's current version at one size, made once. */
async function publicCopy(db: SupabaseClient, d: Design, sizeId: string): Promise<string> {
  const size = sizeById(sizeId);
  if (!size || !d.sizes.includes(sizeId)) throw new Error("Pick one of the design's sizes.");
  const { data: had } = await db.from("creative_assets").select("meta").eq("creative_id", d.id).eq("version_id", d.current_version_id!)
    .eq("kind", "share").eq("size", sizeId).limit(1).maybeSingle();
  const url = (had?.meta as { url?: string } | null)?.url;
  if (url) return url;

  const { data: v } = await db.from("creative_versions").select("layout, art").eq("id", d.current_version_id!).maybeSingle();
  if (!v) throw new Error("Design not found.");
  // 1600px on the long side keeps MMS under carrier limits and is plenty for social and email.
  const img = await drawDesign(db, { layout: v.layout as Layout, artPath: (v.art as { path?: string } | null)?.path ?? null, size, max: Math.max(size.w, size.h) > 1600 ? 1600 : 0 });
  const bytes = new Uint8Array(await img.arrayBuffer());
  if (!bytes.length) throw new Error("The picture couldn't be drawn.");
  const path = `redial/${d.id}/${randomUUID()}.png`;
  const { error: up } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: "image/png" });
  if (up) throw new Error(up.message);
  const publicUrl = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const { error } = await db.from("creative_assets").insert({
    creative_id: d.id, version_id: d.current_version_id, kind: "share", size: sizeId, path: `${BUCKET}/${path}`, mime: "image/png",
    bytes: bytes.length, meta: { bucket: BUCKET, url: publicUrl },
  });
  if (error) throw new Error(error.message);
  return publicUrl;
}

/** A public link to the picture (Copy link). */
export async function shareLink(creativeId: string, sizeId: string): Promise<Result<{ url: string }>> {
  await requireStaff("crm.manage");
  try {
    const db = await createClient();
    return { ok: true, data: { url: await publicCopy(db, await design(db, creativeId), sizeId) } };
  } catch (e) { return fail(e); }
}

/** A draft post in Admin → Social with the picture. Pick accounts and publish there. */
export async function socialDraft(creativeId: string, sizeId: string, body: string): Promise<Result<{ id: string }>> {
  await requireStaff("social.manage");
  try {
    const db = await createClient();
    const d = await design(db, creativeId);
    const image = await publicCopy(db, d, sizeId);
    const r = await savePost(db, null, { body: clip(body, 5000) || d.title, image_url: image, account_ids: [], status: "draft", campaign: d.title }, "design");
    if (!r.id) throw new Error(r.error ?? "Couldn't save the post.");
    return { ok: true, data: { id: r.id } };
  } catch (e) { return fail(e); }
}

type EmailInput = { subject: string; heading: string; text: string; button: string; link: string };

function emailSchema(image: string, alt: string, e: Partial<EmailInput>): EmailSchema {
  const base = defaultSchema();
  const link = /^https:\/\//.test(e.link ?? "") ? e.link! : "https://redial.si";
  const blocks: EmailBlock[] = [base.blocks[0], { ...createBlock("image"), url: image, alt, linkUrl: link, padX: 0, padBottom: 24 }];
  if (e.heading?.trim()) blocks.push({ ...createBlock("heading"), text: clip(e.heading, 200) });
  if (e.text?.trim()) blocks.push({ ...createBlock("text"), text: clip(e.text, 4000) });
  if (e.button?.trim()) blocks.push({ ...createBlock("button"), text: clip(e.button, 60), linkUrl: link });
  blocks.push(createBlock("footer"));
  return { ...base, blocks };
}

/** A draft email template (Admin → Communications → Email) with the design as its image. */
export async function emailDraft(creativeId: string, sizeId: string, input: EmailInput): Promise<Result<{ id: string }>> {
  await requireStaff("comms.manage");
  try {
    const db = await createClient();
    const d = await design(db, creativeId);
    const image = await publicCopy(db, d, sizeId);
    const r = await saveTemplateRow(db, null, {
      name: `Design: ${d.title}`.slice(0, 120), subject: clip(input.subject, 300) || d.title, category: "sales", status: "draft", mode: "blocks",
      schema: emailSchema(image, d.title, input),
    }, "admin");
    if (!("id" in r) || !r.id) throw new Error(("error" in r && r.error) || "Couldn't save the email.");
    return { ok: true, data: { id: r.id as string } };
  } catch (e) { return fail(e); }
}

/** Emails one contact their design ("Send sample"). Unsubscribes are skipped;
 *  the email is logged on their CRM timeline. */
export async function sendSample(creativeId: string, contactId: string, sizeId: string, input: { subject: string; text: string }): Promise<Result<{ message: string }>> {
  await requireStaff("comms.manage");
  try {
    const db = await createClient();
    const d = await design(db, creativeId);
    needApproved(d);
    if (!isUuid(contactId)) throw new Error("Pick a contact.");
    const [to] = await contactRecipients(db, [contactId]);
    if (!to) throw new Error("That contact has no email address.");
    const subject = clip(input.subject, 300);
    if (!subject) throw new Error("Add a subject.");
    const image = await publicCopy(db, d, sizeId);
    const schema = emailSchema(image, d.title, { text: input.text });
    const res = await sendToRecipients(db, { subject, html: schemaToHtml(schema, { origin: siteUrl("") }), text: schemaToText(schema) }, [to]);
    await adminAudit(db, "design.sample.send", { type: "creative", id: d.id }, { contact_id: contactId, sent: res.sent, skipped: res.skipped });
    if (res.skipped) throw new Error("They unsubscribed from email, so it wasn't sent.");
    if (!res.sent) throw new Error(res.errors[0] ?? "The email couldn't be sent.");
    await markSent(db, d);
    return { ok: true, data: { message: `Sent to ${to.email}.` } };
  } catch (e) { return fail(e); }
}

/** Texts one contact the picture (MMS). Numbers that replied STOP are refused. */
export async function textDesign(creativeId: string, contactId: string, sizeId: string, body: string): Promise<Result<{ message: string }>> {
  await requireStaff("comms.manage");
  try {
    const db = await createClient();
    const d = await design(db, creativeId);
    needApproved(d);
    if (!isUuid(contactId)) throw new Error("Pick a contact.");
    const { data: c } = await db.from("crm_contacts").select("id, phone").eq("id", contactId).maybeSingle();
    if (!c?.phone) throw new Error("That contact has no phone number.");
    const image = await publicCopy(db, d, sizeId);
    const r = await sendText({ to: c.phone, body: clip(body, 1500) || d.title, contactId, mediaUrl: image });
    if (r.error) throw new Error(r.error);
    await markSent(db, d);
    return { ok: true, data: { message: r.ok ?? "Sent." } };
  } catch (e) { return fail(e); }
}

/** Links the design to a contact's record (or unlinks it), with a timeline note. */
export async function attachCreative(creativeId: string, contactId: string | null): Promise<Result<null>> {
  await requireStaff("crm.manage");
  try {
    const db = await createClient();
    if (!isUuid(creativeId) || (contactId && !isUuid(contactId))) throw new Error("Design not found.");
    const { data: d } = await db.from("creatives").select("id, title").eq("id", creativeId).maybeSingle();
    if (!d) throw new Error("Design not found.");
    const { error } = await db.from("creatives").update({ contact_id: contactId }).eq("id", creativeId);
    if (error) throw new Error(error.message);
    if (contactId) {
      await db.from("crm_activities").insert({ kind: "note", contact_id: contactId, body: `Design attached: "${d.title}"\n${siteUrl(`/design/${d.id}`)}` });
    }
    revalidatePath(`/design/${creativeId}`);
    return { ok: true, data: null };
  } catch (e) { return fail(e); }
}

export type PageInput = { slug: string; headline: string; body: string; cta: string; size: string; published: boolean };

/** Saves the design's landing page (/d/<slug>). Going live needs an approved design. */
export async function savePage(creativeId: string, input: PageInput): Promise<Result<{ slug: string }>> {
  await requireStaff("crm.manage");
  try {
    const db = await createClient();
    const d = await design(db, creativeId);
    if (input.published) needApproved(d);
    const slug = clip(input.slug, 60).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
    if (!/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(slug)) throw new Error("The link needs 3 to 60 letters, numbers or dashes.");
    const headline = clip(input.headline, 160);
    if (!headline) throw new Error("Add a headline.");
    const image = await publicCopy(db, d, input.size);
    const row = { slug, headline, body: clip(input.body, 2000) || null, cta: clip(input.cta, 40) || "Get in touch", image_url: image, published: input.published };
    const { data: had } = await db.from("creative_pages").select("id").eq("creative_id", d.id).maybeSingle();
    const { error } = had
      ? await db.from("creative_pages").update(row).eq("id", had.id)
      : await db.from("creative_pages").insert({ ...row, creative_id: d.id });
    if (error) throw new Error(error.code === "23505" ? "That link is taken. Try another." : error.message);
    await adminAudit(db, "design.page.save", { type: "creative", id: d.id }, { slug, published: input.published });
    revalidatePath(`/d/${slug}`);
    revalidatePath(`/design/${d.id}`);
    return { ok: true, data: { slug } };
  } catch (e) { return fail(e); }
}

// An approved design that reached someone becomes Sent.
async function markSent(db: SupabaseClient, d: Design) {
  if (d.status === "approved") await db.from("creatives").update({ status: "sent" }).eq("id", d.id);
  revalidatePath("/design");
  revalidatePath(`/design/${d.id}`);
}
