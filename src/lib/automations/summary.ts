import { BLOCKS, type Source } from "./blocks.ts";
import { callSummary } from "./call-blocks.ts";
import type { AutoNode } from "./schema.ts";

// The one-line summary under a block's name on the canvas, made from its
// settings. Pickers show the chosen item's name.

type Opt = { value: string; label: string };
const unitText = (n: number, u: string) => `${n} ${n === 1 ? u.replace(/s$/, "") : u}`;
const clip = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n)}…` : s);

export function summary(n: Pick<AutoNode, "type" | "config">, choices: Record<Source, Opt[]>): string {
  const c = n.config as Record<string, unknown>;
  if (BLOCKS[n.type].callForm) return callSummary(n.type, c);
  const pick = (source: Source, key: string, none = "") => {
    const v = String(c[key] ?? "");
    return v ? choices[source].find((o) => o.value === v)?.label ?? "(not found)" : none;
  };
  const opt = (key: string) => {
    const f = BLOCKS[n.type].fields.find((x) => x.key === key);
    return f && f.kind === "select" ? f.options.find(([v]) => v === c[key])?.[1] ?? String(c[key] ?? "") : String(c[key] ?? "");
  };
  switch (n.type) {
    case "trigger.tag": return c.tag ? `Tag "${String(c.tag)}" ${String(c.change)}` : "Choose the tag";
    case "trigger.lead_status": return `Status becomes ${opt("status")}`;
    case "trigger.deal_stage": return pick("stage", "stage", "Any stage");
    case "trigger.deal_stalled": return `No change for ${unitText(Number(c.days ?? 14), "days")}`;
    case "trigger.booking": return `Booking ${opt("event").toLowerCase()}`;
    case "trigger.before_booking": return `${unitText(Number(c.amount ?? 24), String(c.unit ?? "hours"))} before each booking`;
    case "trigger.missed_call": case "trigger.voicemail": case "trigger.call_ended": return pick("line", "lineId", "Any of your lines");
    case "trigger.ai_outcome": return `${pick("agent", "agentId", "Any agent")} · ${opt("outcome")}`;
    case "trigger.text_received": return c.keyword ? `Texts starting with "${String(c.keyword)}"` : `Any text to ${pick("line", "lineId", "your lines")}`;
    case "trigger.schedule": return `Every ${String(c.every)}${c.every === "week" ? ` on ${opt("weekday")}` : ""} at ${String(c.time)} · ${opt("who")}${c.who === "tag" && c.tag ? ` "${String(c.tag)}"` : ""}`;
    case "trigger.date": return `${opt("field")}${Number(c.daysBefore) ? `, ${unitText(Number(c.daysBefore), "days")} before` : ""}`;
    case "wait": return `For ${unitText(Number(c.amount ?? 1), String(c.unit ?? "days"))}`;
    case "wait_until": return c.mode === "time" ? `Until ${String(c.time)}` : c.mode === "weekday" ? `Until ${opt("weekday")}` : `${unitText(Number(c.amount ?? 2), "hours")} ${c.mode === "before_booking" ? "before" : "after"} their booking`;
    case "wait_for": return `${opt("event")}, up to ${unitText(Number(c.amount ?? 2), String(c.unit ?? "days"))}`;
    case "split": return `${((c.rules as unknown[]) ?? []).length} rule(s), checked in order`;
    case "ab": return ((c.branches as { label: string; percent: number }[]) ?? []).map((b) => `${b.label} ${b.percent}%`).join(" · ");
    case "hours": return `${opt("days")}, ${String(c.from)}–${String(c.to)}`;
    case "goal": return opt("event");
    case "go_to": return pick("automation", "automationId", "Choose the automation");
    case "send_email": return c.templateId ? `Template: ${pick("emailTemplate", "templateId")}` : c.subject ? `“${clip(String(c.subject))}”` : "Choose a template or write it";
    case "email_team": case "sms_team": case "notify": return `${pick("member", "to", "The contact's owner")}${c.title || c.subject ? `: ${clip(String(c.title ?? c.subject))}` : ""}`;
    case "send_sms": return c.body ? `“${clip(String(c.body))}”` : "Write the message";
    case "ai_call": return pick("agent", "agentId", "Choose the AI Voice Agent");
    case "call_bridge": return `Rings ${pick("member", "to", "the owner")} first`;
    case "send_to_tree": return pick("callTree", "callTreeId", "Choose the Call Tree");
    case "update_contact": return `${opt("field")} → ${String(c.value || "(empty)")}`;
    case "tag": return `${c.action === "remove" ? "Remove" : "Add"} ${((c.tags as string[]) ?? []).join(", ") || "tags"}`;
    case "lead_status": return `Status: ${opt("status")}`;
    case "create_deal": case "move_stage": return pick("stage", "stage", "Choose the stage");
    case "assign_owner": return c.mode === "round_robin" ? "Take turns" : pick("member", "userId", "Choose the person");
    case "add_note": return c.text ? `“${clip(String(c.text))}”` : "Write the note";
    case "create_task": case "plan_task": return c.title ? clip(String(c.title)) : "Name the task";
    case "opt_out": return `Stop ${opt("channel").toLowerCase()}`;
    case "booking_link": return `By ${opt("via").toLowerCase()}`;
    case "create_event": case "video_meeting": return c.title ? clip(String(c.title)) : BLOCKS[n.type].label;
    case "ai_write": return clip(String(c.prompt ?? ""));
    case "ai_classify": return ((c.intents as { label: string }[]) ?? []).map((i) => i.label).join(" · ");
    case "approval": return `${pick("member", "to", "The contact's owner")} approves`;
    case "set": return `${String(c.name || "value")} = ${clip(String(c.value ?? ""), 40)}`;
    case "http": return `${String(c.method)} ${String(c.url || "(no URL)")}`;
    case "lookup": return `By ${opt("by").toLowerCase()}`;
    default: return BLOCKS[n.type].description;
  }
}
