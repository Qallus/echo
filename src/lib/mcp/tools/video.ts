import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { canUseVideo } from "@/lib/video/access";
import { siteUrl } from "@/lib/notify/senders";
import { dialInNumber, formatNumber, formatPin } from "@/lib/video/dial-in";
import type { McpContext } from "../auth";
import { ToolError, defineTool } from "../audit";
import { check, id, limitArg } from "./shared";

// Redial video meetings over MCP (staff only while video is being built):
// set one up for later, list them, and read one with its recording and
// summary. Creating a meeting never emails anyone: it returns the guest link
// to share, and the host's own page to start it from.

const STATUS = ["scheduled", "live", "ended", "canceled"] as const;
const COLS = "id, title, status, scheduled_start, scheduled_end, started_at, ended_at, record, lobby, join_code, contact_id, deal_id, booking_id, workspace_id, created_at, dial_pin";
type Row = { id: string; join_code: string; dial_pin: string | null } & Record<string, unknown>;
// dial_in: how phone-only guests join (when dial-in is set up and the meeting is open).
const withLinks = (m: Row, dialNumber: string | null) => {
  const { join_code, dial_pin, ...rest } = m;
  const dial_in = dialNumber && dial_pin ? { number: formatNumber(dialNumber), pin: formatPin(dial_pin) } : null;
  return { ...rest, guest_link: siteUrl(`/m/${join_code}`), host_link: siteUrl(`/video/${m.id}`), dial_in };
};

export function registerVideoTools(server: McpServer, ctx: McpContext) {
  const base = { prefix: "", domain: "bookings" } as const;
  const gate = async () => { if (!(await canUseVideo(ctx.supabase))) throw new ToolError("Video meetings aren't open yet."); };

  defineTool(server, ctx, "video_meeting_create", {
    ...base, risk: "write", title: "Set up a video meeting",
    description: "Schedules a Redial video meeting in your Personal workspace and returns guest_link (for guests; they wait in a lobby until you let them in) and host_link (open it to start). Optionally linked to a CRM contact or deal, so the recording and summary land on their timeline. Nobody is emailed: share the guest link yourself, or use the Video page in Redial to send invitations. starts_at is an ISO time with an offset.",
    inputSchema: z.object({
      title: z.string().trim().min(1).max(200),
      starts_at: z.iso.datetime({ offset: true }),
      minutes: z.number().int().min(5).max(480).default(30),
      record: z.enum(["off", "ask", "auto"]).default("ask").describe("off: no recording; ask: the host can start it; auto: it starts when the host joins"),
      contact_id: id("CRM contact").optional(), deal_id: id("CRM deal").optional(),
    }),
  }, async ({ title, starts_at, minutes, record, contact_id, deal_id }) => {
    await gate();
    const start = new Date(starts_at);
    if (start.getTime() < Date.now() - 5 * 60_000) throw new ToolError("That time has already passed.");
    const { data: ws, error: e1 } = await ctx.supabase.from("workspaces").select("id").eq("created_by", ctx.user.id).eq("is_personal", true).maybeSingle();
    check(e1);
    if (!ws) throw new ToolError("No Personal workspace to hold the meeting in.");
    // Links only to records this person can see (RLS).
    const [{ data: deal }, { data: contact }] = await Promise.all([
      deal_id ? ctx.supabase.from("crm_deals").select("id, contact_id").eq("id", deal_id).maybeSingle() : Promise.resolve({ data: null }),
      contact_id ? ctx.supabase.from("crm_contacts").select("id").eq("id", contact_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    if (deal_id && !deal) throw new ToolError("Deal not found.");
    if (contact_id && !contact) throw new ToolError("Contact not found.");
    const { data, error } = await ctx.supabase.from("video_meetings").insert({
      workspace_id: ws.id, host_id: ctx.user.id, title, status: "scheduled", record, lobby: true,
      scheduled_start: start.toISOString(), scheduled_end: new Date(start.getTime() + minutes * 60_000).toISOString(),
      contact_id: contact?.id ?? deal?.contact_id ?? null, deal_id: deal?.id ?? null,
    }).select(COLS).single();
    check(error);
    return { targetId: data!.id as string, data: { meeting: withLinks(data as Row, await dialInNumber()) } };
  });

  defineTool(server, ctx, "video_meeting_list", {
    ...base, risk: "read", title: "List video meetings",
    description: "Your Redial video meetings, soonest upcoming first, or filtered by status (scheduled, live, ended, canceled), contact or deal. Each has guest_link, host_link and dial_in (phone number and PIN for guests without a computer, when dial-in is set up).",
    inputSchema: z.object({ status: z.enum(STATUS).optional(), contact_id: id("CRM contact").optional(), deal_id: id("CRM deal").optional(), limit: limitArg }),
  }, async ({ status, contact_id, deal_id, limit }) => {
    await gate();
    let q = ctx.supabase.from("video_meetings").select(COLS);
    if (status) q = q.eq("status", status);
    if (contact_id) q = q.eq("contact_id", contact_id);
    if (deal_id) q = q.eq("deal_id", deal_id);
    const upcoming = status === "scheduled" || status === "live";
    const [{ data, error }, dialNumber] = await Promise.all([q.order(upcoming ? "scheduled_start" : "created_at", { ascending: upcoming, nullsFirst: false }).limit(limit), dialInNumber()]);
    check(error);
    return { data: { meetings: (data ?? []).map((m) => withLinks(m as Row, dialNumber)) } };
  });

  defineTool(server, ctx, "video_meeting_get", {
    ...base, risk: "read", title: "Read a video meeting",
    description: "One video meeting: its links, who was invited or joined, the chat, and once recorded, the recording id with its summary overview and action items (read the full transcript with the recording tools).",
    inputSchema: z.object({ meeting_id: id("Video meeting") }),
  }, async ({ meeting_id }) => {
    await gate();
    const { data: m, error } = await ctx.supabase.from("video_meetings").select(COLS).eq("id", meeting_id).maybeSingle();
    check(error);
    if (!m) throw new ToolError("Meeting not found.");
    const [{ data: people }, { data: chat }, { data: rec }] = await Promise.all([
      ctx.supabase.from("video_participants").select("name, email, role, contact_id, joined_at, left_at").eq("meeting_id", meeting_id).is("denied_at", null).order("created_at"),
      ctx.supabase.from("video_messages").select("name, body, created_at").eq("meeting_id", meeting_id).order("created_at").limit(200),
      ctx.supabase.from("video_egresses").select("recording_id").eq("meeting_id", meeting_id).eq("status", "done").not("recording_id", "is", null),
    ]);
    const ids = (rec ?? []).map((r) => r.recording_id as string);
    const [{ data: summaries }, { data: items }] = ids.length
      ? await Promise.all([
        ctx.supabase.from("summaries").select("recording_id, overview").in("recording_id", ids),
        ctx.supabase.from("action_items").select("recording_id, owner_name, text, done").in("recording_id", ids).order("position"),
      ])
      : [{ data: [] }, { data: [] }];
    return {
      targetId: meeting_id,
      data: {
        meeting: withLinks(m as Row, await dialInNumber()), people: people ?? [], chat: chat ?? [],
        recordings: ids.map((rid) => ({
          recording_id: rid, link: siteUrl(`/recordings/${rid}`),
          overview: (summaries ?? []).find((s) => s.recording_id === rid)?.overview ?? null,
          action_items: (items ?? []).filter((i) => i.recording_id === rid).map(({ owner_name, text, done }) => ({ owner: owner_name, text, done })),
        })),
      },
    };
  });
}
