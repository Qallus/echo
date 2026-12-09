import "server-only";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminAudit } from "@/lib/admin/audit";
import { can, type Staff } from "@/lib/admin/guard";
import { siteUrl } from "@/lib/notify/senders";
import { listDesigns, makeDesign } from "./create";
import { DEFAULT_SIZES } from "./sizes";
import { CREATIVE_TYPES } from "./types";

// Ask Echo's Design tools (staff only): find designs, and make one from an
// idea ("make a TGIF ad for Taqueria X"). The same work as the connector's
// creative_* tools (create.ts); RLS checks the signed-in user.

const editor = (id: string) => siteUrl(`/design/${id}`);
const TYPES = CREATIVE_TYPES.map((t) => t.id) as [string, ...string[]];

export const DESIGN_TOOLS_NOTE = `You can work with Redial's Design section (ads and marketing pictures):
- design_list finds designs.
- design_create makes a new design from an idea: AI writes the words and paints a picture (about 30 seconds, a small AI cost). Before calling it, say in one short line that you're making it. Afterwards give the link so they can open it, pick, edit and approve. Nothing is sent to anyone.
Only make a design when the person asks for one.`;

// A business by name among Redial's CRM contacts: one clear match, or a question back.
async function findBusiness(db: SupabaseClient, name: string): Promise<{ id: string; name: string } | { error: string }> {
  const term = name.trim().replace(/[%_,()]/g, " ").slice(0, 80);
  const { data } = await db.from("crm_contacts").select("id, company_name, first_name, last_name").is("workspace_id", null)
    .or(`company_name.ilike.%${term}%,first_name.ilike.%${term}%,last_name.ilike.%${term}%`).limit(6);
  const rows = (data ?? []).map((c) => ({ id: c.id, name: c.company_name || [c.first_name, c.last_name].filter(Boolean).join(" ") }));
  const exact = rows.filter((r) => r.name.toLowerCase() === term.toLowerCase());
  if (exact.length === 1) return exact[0];
  if (rows.length === 1) return rows[0];
  if (!rows.length) return { error: `No CRM contact matches "${name}". Add them as a lead first, or make the ad without a business.` };
  return { error: `Several contacts match "${name}": ${rows.map((r) => r.name).join("; ")}. Ask which one.` };
}

export function designChatTools(db: SupabaseClient, staff: Staff | null): ToolSet | null {
  if (!can(staff, "crm.view")) return null;
  const tools: ToolSet = {
    design_list: tool({
      description: "Redial's designs in Design, newest first, with links to open them.",
      inputSchema: z.object({ query: z.string().max(80).optional().describe("Words in the title or idea") }),
      execute: async ({ query }) => {
        try { return { designs: await listDesigns(db, { query, limit: 10 }, editor) }; }
        catch (e) { return { error: e instanceof Error ? e.message : "Couldn't list designs." }; }
      },
    }),
  };
  if (!can(staff, "crm.manage")) return tools;
  tools.design_create = tool({
    description: "Makes a new design from an idea: the words (headline, offer, button) and one picture, saved in Design's Library. For a business's own ad pass its name and goal their_business; to pitch Redial to them use pitch_redial.",
    inputSchema: z.object({
      idea: z.string().min(5).max(4000).describe("The idea in plain words, with any price, offer, address or hours they gave"),
      type: z.enum(TYPES).default("ad").describe("ad, social, story, email, sms, hero, flyer, display or print"),
      business: z.string().max(120).optional().describe("The business's name as it appears in the CRM"),
      goal: z.enum(["own", "their_business", "pitch_redial"]).default("own"),
    }),
    execute: async ({ idea, type, business, goal }) => {
      let businessKey: string | null = null;
      if (goal !== "own") {
        if (!business) return { error: "Which business is it for?" };
        const found = await findBusiness(db, business);
        if ("error" in found) return found;
        businessKey = `c:${found.id}`;
      }
      const r = await makeDesign(db, { type, sizes: DEFAULT_SIZES[type] ?? ["story"], prompt: idea, goal, businessKey }, 1);
      if (!r.ok) return { error: r.error };
      await adminAudit(db, "design.create", { type: "creative", id: r.data.id }, { via: "ask_echo" });
      const painted = r.data.variations.some((v) => v.versionId);
      return {
        title: r.data.title, headline: r.data.headline, url: editor(r.data.id),
        note: painted ? "One picture made. In the editor they can paint the other two variations, edit and approve." : "The words are saved, but the picture couldn't be made. They can paint it in the editor.",
      };
    },
  });
  return tools;
}
