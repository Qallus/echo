import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { adminAudit } from "@/lib/admin/audit";
import { listDesigns, makeDesign, paintVariation, pickVersion } from "@/lib/creative/create";
import { checkDesign } from "@/lib/creative/limits";
import { design, publicCopy } from "@/lib/creative/share";
import { DEFAULT_SIZES, sizeById } from "@/lib/creative/sizes";
import { STYLES } from "@/lib/creative/layout";
import { CREATIVE_STATUSES, CREATIVE_TYPES } from "@/lib/creative/types";
import { siteUrl } from "@/lib/notify/senders";
import type { McpContext } from "../auth";
import { ToolError, defineTool } from "../audit";
import { check, found, id } from "./shared";

// Design (/design, "creatives" in code) through the connector: list and read
// designs, make a new one from an idea (AI writes the brief and paints the
// pictures), paint more variations, pick one, and get a public picture link.
// Staff only: crm.view to read, crm.manage to change. RLS checks again.
// Sending to people (texts, sample emails, live pages) stays in the editor.

const editor = (designId: string) => siteUrl(`/design/${designId}`);
const TYPES = CREATIVE_TYPES.map((t) => t.id) as [string, ...string[]];
const STATUS = CREATIVE_STATUSES.map((s) => s.id) as [string, ...string[]];

export function registerCreativeTools(server: McpServer, ctx: McpContext, perms: string[]) {
  if (!perms.includes("crm.view")) return;
  const manage = () => { if (!perms.includes("crm.manage")) throw new ToolError("You can see designs but not change them."); };
  const base = { prefix: "", domain: "creative" } as const;

  defineTool(server, ctx, "creative_list", {
    ...base, risk: "read", title: "Designs",
    description: "Redial's designs in Design (ads, social posts, stories, email headers, MMS pictures, flyers, print), newest first, with a link to open each in the editor.",
    inputSchema: z.object({
      query: z.string().max(80).optional().describe("Words in the title or idea"),
      status: z.enum(STATUS).optional().describe("Leave out for everything except archived"),
      limit: z.number().int().min(1).max(100).default(25),
    }),
  }, async ({ query, status, limit }) => {
    try { return { data: { designs: await listDesigns(ctx.supabase, { query, status, limit }, editor) } }; }
    catch (e) { throw new ToolError(e instanceof Error ? e.message : "Couldn't list designs."); }
  });

  defineTool(server, ctx, "creative_get", {
    ...base, risk: "read", title: "A design",
    description: "One design: its brief (headline, offer, call to action, the three picture ideas), sizes, saved versions (which one is current) and its landing page.",
    inputSchema: z.object({ design_id: id("Design") }),
  }, async ({ design_id }) => {
    const [{ data: c, error }, { data: versions }, { data: page }] = await Promise.all([
      ctx.supabase.from("creatives").select("id, title, type, status, sizes, prompt, brief, current_version_id, contact_id, updated_at").eq("id", design_id).maybeSingle(),
      ctx.supabase.from("creative_versions").select("id, label, created_at").eq("creative_id", design_id).order("created_at", { ascending: false }).limit(50),
      ctx.supabase.from("creative_pages").select("slug, published, views").eq("creative_id", design_id).maybeSingle(),
    ]);
    check(error);
    const d = found(c, "Design");
    const brief = (d.brief ?? {}) as { text?: unknown; variations?: { art?: string; template?: string }[]; business?: { name?: string } | null; style?: string | null };
    return {
      targetId: d.id,
      data: {
        id: d.id, title: d.title, type: d.type, status: d.status, idea: d.prompt, url: editor(d.id), contact_id: d.contact_id,
        sizes: d.sizes.map((s: string) => ({ id: s, label: sizeById(s)?.label ?? s })),
        business: brief.business?.name ?? null, style: brief.style ?? null, words: brief.text ?? null,
        picture_ideas: (brief.variations ?? []).map((v, i) => ({ variation: i + 1, template: v.template, picture: v.art })),
        versions: (versions ?? []).map((v) => ({ id: v.id, label: v.label, created_at: v.created_at, current: v.id === d.current_version_id })),
        landing_page: page ? { url: siteUrl(`/d/${page.slug}`), live: page.published, views: page.views } : null,
      },
    };
  });

  defineTool(server, ctx, "creative_create", {
    ...base, risk: "write", title: "Make a design",
    description: "Makes a new design from an idea: AI writes the words (headline, offer, button) and paints up to 3 picture variations, which appear in Design's Library. Each picture is an AI image generation and costs a little money; it takes about a minute. Words are laid out by Redial, so they're spelled right and editable. For a business's own ad pass goal their_business with its contact_id or prospect_id; to pitch Redial to them use pitch_redial. Nothing is sent to anyone.",
    inputSchema: z.object({
      idea: z.string().trim().min(5).max(8000).describe("The idea in plain words, e.g. \"TGIF combo $18, tacos and a drink, Fridays only\""),
      type: z.enum(TYPES).default("ad").describe("ad, social, story, email, sms, hero, flyer, display or print"),
      sizes: z.array(z.string().max(40)).max(20).optional().describe("Size ids (story, post, square, link, rect, email, mms, hero, flyer, card, yard...). Leave out for the type's usual sizes."),
      style: z.enum(STYLES).optional(),
      goal: z.enum(["own", "their_business", "pitch_redial"]).default("own").describe("own: Redial's ad. their_business: an ad for the business. pitch_redial: Redial pitched to the business."),
      contact_id: z.uuid().optional().describe("CRM contact (the business) for their_business / pitch_redial"),
      prospect_id: z.uuid().optional().describe("Lead Gen prospect instead of a contact"),
      recording_id: z.uuid().optional().describe("Use an Echo recording's summary as the idea"),
      kit_id: z.uuid().optional().describe("A brand kit to use instead of the usual one"),
      variations: z.number().int().min(0).max(3).default(3).describe("Pictures to paint now (0 = words only; paint later with creative_variations)"),
    }),
  }, async (a) => {
    manage();
    const sizes = (a.sizes?.length ? a.sizes : DEFAULT_SIZES[a.type] ?? ["story"]).filter((s) => sizeById(s));
    if (!sizes.length) throw new ToolError("None of those sizes exist. Try story, post, square, link, email, mms, hero or flyer.");
    if (a.goal !== "own" && !a.contact_id && !a.prospect_id) throw new ToolError("Pass the business's contact_id or prospect_id for that goal.");
    const businessKey = a.contact_id ? `c:${a.contact_id}` : a.prospect_id ? `p:${a.prospect_id}` : null;
    const r = await makeDesign(ctx.supabase, {
      type: a.type, sizes, prompt: a.idea, style: a.style ?? null, goal: a.goal, businessKey, recordingId: a.recording_id ?? null, kitId: a.kit_id ?? null,
    }, a.variations);
    if (!r.ok) throw new ToolError(r.error);
    await adminAudit(ctx.supabase, "design.create", { type: "creative", id: r.data.id }, { via: "mcp", variations: r.data.variations.length });
    const painted = r.data.variations.filter((v) => v.versionId).length;
    return {
      targetId: r.data.id,
      data: {
        design_id: r.data.id, title: r.data.title, headline: r.data.headline, url: editor(r.data.id), variations: r.data.variations,
        message: painted ? `Made ${painted} of ${r.data.variations.length} pictures. Open the link to pick one, edit and approve.` : "Saved the words. Paint pictures with creative_variations.",
      },
    };
  });

  defineTool(server, ctx, "creative_variations", {
    ...base, risk: "write", title: "Paint variations",
    description: "Paints picture variations (1-3, from the design's brief) for a design, each saved as a new version. Each is an AI image generation and costs a little money. Pass choose to make a saved version the current one instead (free).",
    inputSchema: z.object({
      design_id: id("Design"),
      variations: z.array(z.number().int().min(1).max(3)).min(1).max(3).optional().describe("Which to paint, e.g. [1, 3]"),
      choose: z.uuid().optional().describe("A version id (from creative_get) to make current"),
    }),
  }, async ({ design_id, variations, choose }) => {
    manage();
    if (choose) {
      const r = await pickVersion(ctx.supabase, design_id, choose);
      if (!r.ok) throw new ToolError(r.error);
      return { targetId: design_id, data: { current_version_id: choose, url: editor(design_id) } };
    }
    if (!variations?.length) throw new ToolError("Pass variations to paint, or choose to pick a version.");
    const list = [...new Set(variations)];
    try { await checkDesign(ctx.supabase, { pictures: list.length }); }
    catch (e) { throw new ToolError(e instanceof Error ? e.message : "Not allowed."); }
    const out = await Promise.all(list.map((n) => paintVariation(ctx.supabase, design_id, n - 1)));
    const results = out.map((r, i) => (r.ok ? { variation: list[i], version_id: r.data.versionId } : { variation: list[i], error: r.error }));
    if (!results.some((r) => "version_id" in r)) throw new ToolError(results.map((r) => ("error" in r ? r.error : "")).join(" "));
    return { targetId: design_id, data: { results, url: editor(design_id) } };
  });

  defineTool(server, ctx, "creative_share_link", {
    ...base, risk: "write", title: "Public picture link",
    description: "A public https link to the design's current picture at one size (made once, then reused), for posts or messages. Anyone with the link can see the picture. Save edits in the editor first: the link shows the current version.",
    inputSchema: z.object({ design_id: id("Design"), size: z.string().max(40).describe("One of the design's size ids (see creative_get)") }),
  }, async ({ design_id, size }) => {
    manage();
    try {
      const d = await design(ctx.supabase, design_id);
      return { targetId: design_id, data: { url: await publicCopy(ctx.supabase, d, size), size } };
    } catch (e) { throw new ToolError(e instanceof Error ? e.message : "Couldn't make the link."); }
  });
}
