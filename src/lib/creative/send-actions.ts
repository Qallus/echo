"use server";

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
import { requireDesign } from "./scope";
import { pickVersion } from "./create";
import { design, needApproved, publicCopy, type Design } from "./share";

// Design step 7: sending a design out. Designs stay private; the first time a
// size is shared, a PNG copy goes to the public 'creative-share' bucket (one
// per version and size, reused after that). Drafts (social, email) need only
// the design; anything that reaches a person or the public (text, sample
// email, live landing page) needs an approved design.

type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : String(e || "Something went wrong.") });
const clip = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** A public link to the picture (Copy link). Anyone with Design can share
 *  their own; the rest of the Send sheet is Redial's (staff). */
export async function shareLink(creativeId: string, sizeId: string): Promise<Result<{ url: string }>> {
  await requireDesign("crm.manage");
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

export type PageInput = {
  slug: string; headline: string; body: string; cta: string; size: string; published: boolean;
  /** A/B test: another saved version of the design (and optionally another headline). null = no test. */
  versionB?: string | null; headlineB?: string;
};

/** Saves the design's landing page (/d/<slug>). Going live needs an approved design.
 *  With version B the page becomes an A/B test: each visitor sees one side;
 *  changing or ending the test starts the counts again. */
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
    const versionB = input.versionB && isUuid(input.versionB) ? input.versionB : null;
    if (versionB === d.current_version_id) throw new Error("Version B has to be a different version from the current one.");
    const image = await publicCopy(db, d, input.size);
    const imageB = versionB ? await publicCopy(db, d, input.size, versionB) : null;
    const headlineB = versionB ? clip(input.headlineB, 160) || null : null;
    const { data: had } = await db.from("creative_pages").select("id, version_b_id, headline_b, image_url_b, ab_started_at").eq("creative_id", d.id).maybeSingle();
    // A new or changed test starts counting again; the same test keeps its counts.
    // "now" is the database's clock (leads are stamped by it too), not this server's.
    const sameTest = had && had.version_b_id === versionB && (had.headline_b ?? null) === headlineB && had.image_url_b === imageB;
    const ab = sameTest ? {} : { version_b_id: versionB, image_url_b: imageB, headline_b: headlineB, views_a: 0, views_b: 0, ab_started_at: versionB ? "now" : null };
    const row = { slug, headline, body: clip(input.body, 2000) || null, cta: clip(input.cta, 40) || "Get in touch", image_url: image, published: input.published, ...ab };
    const { error } = had
      ? await db.from("creative_pages").update(row).eq("id", had.id)
      : await db.from("creative_pages").insert({ ...row, creative_id: d.id });
    if (error) throw new Error(error.code === "23505" ? "That link is taken. Try another." : error.message);
    await adminAudit(db, "design.page.save", { type: "creative", id: d.id }, { slug, published: input.published, ab_test: Boolean(versionB) });
    revalidatePath(`/d/${slug}`);
    revalidatePath(`/design/${d.id}`);
    return { ok: true, data: { slug } };
  } catch (e) { return fail(e); }
}

/** Ends the A/B test and keeps one side. Keeping B makes that version the
 *  design's current one and puts its picture and headline on the page. */
export async function endTest(creativeId: string, keep: "a" | "b"): Promise<Result<null>> {
  await requireStaff("crm.manage");
  try {
    const db = await createClient();
    const d = await design(db, creativeId);
    const { data: pg } = await db.from("creative_pages").select("id, slug, headline, version_b_id, image_url_b, headline_b").eq("creative_id", d.id).maybeSingle();
    if (!pg?.image_url_b) throw new Error("There's no test running.");
    if (keep === "b" && !pg.version_b_id) throw new Error("Version B was deleted. Keep A instead.");
    if (keep === "b") {
      const r = await pickVersion(db, d.id, pg.version_b_id!);
      if (!r.ok) throw new Error(r.error);
    }
    const winner = keep === "b" ? { image_url: pg.image_url_b, headline: pg.headline_b ?? pg.headline } : {};
    const { error } = await db.from("creative_pages")
      .update({ ...winner, version_b_id: null, image_url_b: null, headline_b: null, views_a: 0, views_b: 0, ab_started_at: null }).eq("id", pg.id);
    if (error) throw new Error(error.message);
    await adminAudit(db, "design.page.ab_end", { type: "creative", id: d.id }, { keep });
    revalidatePath(`/d/${pg.slug}`);
    revalidatePath("/design");
    revalidatePath(`/design/${d.id}`);
    return { ok: true, data: null };
  } catch (e) { return fail(e); }
}

// An approved design that reached someone becomes Sent.
async function markSent(db: SupabaseClient, d: Design) {
  if (d.status === "approved") await db.from("creatives").update({ status: "sent" }).eq("id", d.id);
  revalidatePath("/design");
  revalidatePath(`/design/${d.id}`);
}
