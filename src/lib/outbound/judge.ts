import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { eligibility, type CallWindow, type Eligibility } from "./eligibility";
import type { CallConsent, OutboundJob } from "./types";

// May each of these people be called now? Loads the facts the pure
// eligibility() check needs (consent, do-not-call, STOP, carrier line type)
// in a few queries for a whole list. Used by an agent's People tab (signed-in
// user, RLS) and by the dialer (service role: admin = true, because the
// do-not-call function checks the signed-in user).

export type Person = {
  phone: string | null; timezone: string | null;
  contact: { role: string; kind?: string | null; company_id?: string | null; company_name?: string | null };
};

const chunks = <T,>(a: T[], n = 200) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export async function judge(
  db: SupabaseClient,
  opts: { workspaceId: string | null; job: OutboundJob; window: CallWindow; admin?: boolean; now?: Date },
  people: Person[],
): Promise<Eligibility[]> {
  const phones = [...new Set(people.map((p) => p.phone).filter((p): p is string => Boolean(p)))];
  const consents: Pick<CallConsent, "phone" | "kind" | "purpose" | "source" | "revoked_at">[] = [];
  const blocked = new Map<string, "do_not_call" | "texted_stop">();
  const lineTypes = new Map<string, string | null>();
  // This CRM only (a workspace's, or Redial staff's own where workspace_id is null).
  const wsId = opts.workspaceId;
  const consentQ = (part: string[]) => {
    const q = db.from("call_consents").select("phone, kind, purpose, source, revoked_at").in("phone", part).is("revoked_at", null);
    return wsId ? q.eq("workspace_id", wsId) : q.is("workspace_id", null);
  };
  const dncQ = (part: string[]) => {
    const q = db.from("call_do_not_call").select("phone").in("phone", part);
    return wsId ? q.eq("workspace_id", wsId) : q.is("workspace_id", null);
  };

  for (const part of chunks(phones)) {
    const [c, l, b] = await Promise.all([
      consentQ(part),
      db.from("phone_line_types").select("phone, line_type").in("phone", part),
      opts.admin
        ? Promise.all([
          dncQ(part),
          db.from("phone_opt_outs").select("number").in("number", part),
        ]).then(([d, o]) => [
          ...(d.data ?? []).map((r: { phone: string }) => ({ phone: r.phone, reason: "do_not_call" })),
          ...(o.data ?? []).map((r: { number: string }) => ({ phone: r.number, reason: "texted_stop" })),
        ])
        : db.rpc("outbound_blocked_phones", { p_workspace: opts.workspaceId, p_phones: part }).then((r) => (r.data ?? []) as { phone: string; reason: string }[]),
    ]);
    consents.push(...((c.data ?? []) as typeof consents));
    for (const r of l.data ?? []) lineTypes.set(r.phone, r.line_type);
    // Do-not-call wins over a STOP text when a number is on both.
    for (const r of b) if (!blocked.has(r.phone) || r.reason === "do_not_call") blocked.set(r.phone, r.reason as "do_not_call" | "texted_stop");
  }

  return people.map((p) => eligibility({
    job: opts.job, phone: p.phone, contact: p.contact, consents,
    blocked: p.phone ? blocked.get(p.phone) ?? null : null,
    lineType: p.phone ? lineTypes.get(p.phone) ?? null : null,
    timezone: p.timezone, window: opts.window, now: opts.now,
  }));
}
