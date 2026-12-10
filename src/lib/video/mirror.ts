"use server";

import { generateText, Output } from "ai";
import { z } from "zod";
import { logUsage, resolveCandidates, type ModelChoice, type Resolved } from "@/lib/ai/providers";
import { getAiSettings } from "@/lib/ai/settings";
import { canUseVideo } from "@/lib/video/access";
import { getMyProfile, isUuid, requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

// Mirror in video meetings: a silent helper for the host. The host's browser
// sends the recent live-caption lines; the AI answers with what would help
// right now, using the meeting's contact and deal for context. Nothing is
// stored and nobody else in the meeting sees it.

export type MirrorTip = { kind: "say" | "answer" | "info" | "caution" | "follow_up"; title: string; body: string };

const schema = z.object({
  suggestions: z.array(z.object({
    kind: z.enum(["say", "answer", "info", "caution", "follow_up"]).describe("say: a line to say next; answer: an answer to a question just asked; info: a fact from the context; caution: something to avoid or check; follow_up: a short follow-up email or text to send after the meeting"),
    title: z.string().describe("3-8 words"),
    body: z.string().describe("One or two short sentences, or for follow_up the message itself."),
  })).describe("0-3 new suggestions. Empty if nothing new would help right now."),
});

export async function mirrorSuggest(meetingId: string, input: { lines: { who: string; text: string }[]; before: string[] }): Promise<{ tips?: MirrorTip[]; error?: string }> {
  const user = await requireUser();
  const db = await createClient();
  if (!isUuid(meetingId) || !(await canUseVideo(db))) return { error: "Mirror isn't available here." };
  const { data: m } = await db.from("video_meetings").select("id, title, host_id, workspace_id, contact_id, deal_id").eq("id", meetingId).maybeSingle();
  if (!m) return { error: "Meeting not found." };
  if (m.host_id !== user.id) {
    const { data: me } = await db.from("workspace_members").select("role").eq("workspace_id", m.workspace_id).eq("user_id", user.id).maybeSingle();
    if (me?.role !== "owner" && me?.role !== "admin") return { error: "Only the host can use Mirror." };
  }
  const lines = (input.lines ?? []).slice(-60).map((l) => `${String(l.who).slice(0, 60)}: ${String(l.text).slice(0, 500)}`);
  if (!lines.length) return { tips: [] };

  const [{ data: contact }, { data: deal }, profile] = await Promise.all([
    m.contact_id ? db.from("crm_contacts").select("first_name, last_name, company_name, title, role, notes, interest").eq("id", m.contact_id).maybeSingle() : Promise.resolve({ data: null }),
    m.deal_id ? db.from("crm_deals").select("title, stage, next_step, notes").eq("id", m.deal_id).maybeSingle() : Promise.resolve({ data: null }),
    getMyProfile(),
  ]);
  const first = profile.fullName?.trim().split(/\s+/)[0] || "the host";
  const context = [
    contact && `CONTACT: ${[contact.first_name, contact.last_name].filter(Boolean).join(" ")}${contact.title ? `, ${contact.title}` : ""}${contact.company_name ? ` at ${contact.company_name}` : ""} (${contact.role}).${contact.interest ? ` Interested in: ${contact.interest}.` : ""}${contact.notes ? `\nNotes: ${String(contact.notes).slice(0, 3000)}` : ""}`,
    deal && `DEAL: ${deal.title} (stage: ${deal.stage}).${deal.next_step ? ` Next step: ${deal.next_step}.` : ""}${deal.notes ? `\nNotes: ${String(deal.notes).slice(0, 3000)}` : ""}`,
  ].filter(Boolean).join("\n\n");
  const before = (input.before ?? []).slice(-30).map((t) => `"${String(t).slice(0, 120)}"`).join(", ") || "none";

  const system = `You are Mirror, a silent assistant helping ${first} during a live video meeting called "${m.title}". Only ${first} sees you.
Suggest only what helps right now: the next thing to say, an answer to a question someone just asked, a relevant fact from the context, a caution, or near the end a short follow-up message.
Use only the meeting and the context below. Never invent prices, policies, dates, names or numbers; if you don't have it, suggest asking or following up.
Captions come from speech recognition and may have small mistakes. Keep each suggestion short enough to read at a glance. Don't repeat these earlier suggestions: ${before}.
${context ? `\n${context}` : ""}`;

  const settings = await getAiSettings(db);
  const order = (settings.summaryOrder as ModelChoice[]).filter((x, i, a) => !!x && a.indexOf(x) === i);
  const attempts: Resolved[] = [];
  for (const choice of order) attempts.push(...(await resolveCandidates(db, choice, { settings, workspaceId: m.workspace_id })));
  for (const [i, picked] of attempts.entries()) {
    const started = Date.now();
    try {
      const { output, usage } = await generateText({ model: picked.model, system, prompt: `The meeting so far (newest last):\n${lines.join("\n")}`, output: Output.object({ schema }) });
      void logUsage(db, { feature: "mirror", workspaceId: m.workspace_id, resolved: picked, fallback: i > 0, settings, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, latencyMs: Date.now() - started });
      const seen = new Set((input.before ?? []).map((t) => String(t).toLowerCase()));
      return {
        tips: output.suggestions.slice(0, 3)
          .filter((x) => x.title.trim() && x.body.trim() && !seen.has(x.title.trim().toLowerCase()))
          .map((x) => ({ kind: x.kind, title: x.title.trim().slice(0, 120), body: x.body.trim().slice(0, 2000) })),
      };
    } catch (e) {
      void logUsage(db, { feature: "mirror", workspaceId: m.workspace_id, resolved: picked, fallback: i > 0, settings, ok: false, error: `${picked.label}: ${e instanceof Error ? e.message : String(e)}`, latencyMs: Date.now() - started });
    }
  }
  return { error: "Mirror couldn't reach the AI just now." };
}
