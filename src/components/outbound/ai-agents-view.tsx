"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Bot, Pencil, PhoneIncoming, PhoneOutgoing, Plus, ShieldCheck, Trash2, Workflow } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { CollectionView } from "@/components/collection/collection-view";
import { DetailList, IconTile, muted } from "@/components/collection/kit";
import { deleteOutboundAgent } from "@/lib/outbound/agent-actions";
import type { ConsentRow, DncRow } from "@/lib/outbound/data";
import { jobLabel, statusLabel, type AgentLine, type AgentScript, type OutboundAgent } from "@/lib/outbound/types";
import { VOICES } from "@/lib/redial/types";
import { cn } from "@/lib/utils";
import { AgentSheet } from "./agent-sheet";
import { OutboundHome } from "./outbound-home";

const fmtPhone = (p: string) => (/^\+1\d{10}$/.test(p) ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : p);
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const inboundHref = (lineId: string) => `/agents/ai/assistant?line=${lineId}`;
const scriptHref = (flowId: string) => `/call-tree/${flowId}`;
const voiceLabel = (id: string | null | undefined) => VOICES.find((v) => v.id === id)?.label ?? "Default";

type Row = {
  key: string; kind: "inbound" | "outbound"; name: string; voice: string; what: string; status: string;
  line: string; created: string | null; people: number | null; booked: number | null;
  agent?: OutboundAgent; inbound?: AgentLine;
};

const STATUS_TONE: Record<string, string> = {
  running: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400", answering: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
  paused: "border-amber-500/40 text-amber-700 dark:text-amber-400", draft: "text-muted-foreground",
};
const statusBadge = (r: Row) => (
  <Badge variant="outline" className={cn(STATUS_TONE[r.status])}>{r.kind === "inbound" ? "Answering" : statusLabel(r.status)}</Badge>
);

// Communications -> AI Voice Agents (admin) and AI Voice Agents (users): every
// AI voice agent in one list. Inbound: each line's assistant, which answers
// calls. Outbound: agents that call your people. Same list, search, filters
// and views as the rest of Communications.
export function AiAgentsView({ agents, lines, scripts, consents, dnc, base, readOnly }: {
  agents: OutboundAgent[]; lines: AgentLine[]; scripts: AgentScript[];
  consents: ConsentRow[]; dnc: DncRow[]; base: string; readOnly: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<{ agent: OutboundAgent | null } | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();

  const rows = useMemo<Row[]>(() => [
    ...agents.map((a): Row => ({
      key: `out:${a.id}`, kind: "outbound", name: a.agent_name || a.line?.assistant_name || a.name, voice: voiceLabel(a.voice ?? a.line?.voice),
      what: jobLabel(a.job), status: a.status, line: a.line ? `${a.line.label} · ${fmtPhone(a.line.number)}` : "No line",
      created: a.created_at, people: a.people, booked: a.booked, agent: a,
    })),
    ...lines.map((l): Row => ({
      key: `in:${l.id}`, kind: "inbound", name: l.assistant_name || "Your assistant", voice: voiceLabel(l.voice),
      what: "Answers calls", status: "answering", line: `${l.label} · ${fmtPhone(l.number)}`, created: null, people: null, booked: null, inbound: l,
    })),
  ], [agents, lines]);

  const newAgent = () => setEditing({ agent: null });
  const remove = (a: OutboundAgent, close: () => void) => confirm(`Delete the draft agent "${a.agent_name || a.name}"? Its script stays in the Call Tree builder.`) && start(async () => {
    const r = await deleteOutboundAgent(a.id);
    setMsg(r);
    if (!r.error) { close(); router.refresh(); }
  });

  return (
    <div className="space-y-4">
      {!agents.length && (
        <section className="flex flex-col gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-3">
            <IconTile icon={PhoneOutgoing} />
            <div className="space-y-1">
              <h2 className="font-semibold">Get started with outbound AI voice agents</h2>
              <p className="max-w-2xl text-sm text-muted-foreground">
                Give an agent a name and a voice, pick what it does (follow-ups, reminders, check-ins), and it calls your contacts for you:
                answers questions, books call backs and logs every call on the contact&apos;s timeline.
              </p>
            </div>
          </div>
          {!readOnly && <Button className="shrink-0" onClick={newAgent}><Plus /> Get started</Button>}
        </section>
      )}
      {msg.error && <p className="text-sm text-destructive" role="alert">{msg.error}</p>}
      {msg.ok && <p className="text-sm text-muted-foreground" role="status">{msg.ok}</p>}

      <CollectionView<Row>
        items={rows} getId={(r) => r.key} title={(r) => r.name} noun={["agent", "agents"]} storageKey="ai-voice-agents" defaultView="list"
        media={(r) => <IconTile icon={r.kind === "inbound" ? PhoneIncoming : PhoneOutgoing} />}
        subtitle={(r) => `${r.kind === "inbound" ? "Inbound" : "Outbound"} · ${r.what} · ${r.voice} voice`}
        badge={statusBadge}
        meta={(r) => r.kind === "outbound" ? `${r.people ?? 0} people · ${r.booked ?? 0} booked` : r.line}
        searchText={(r) => `${r.name} ${r.kind} ${r.what} ${r.voice} ${r.line} ${r.agent ? statusLabel(r.status) : "answering"} ${r.agent?.flow?.name ?? ""}`}
        filters={[
          { id: "all", label: "All", test: () => true },
          { id: "outbound", label: "Outbound", group: "Type", icon: PhoneOutgoing, test: (r) => r.kind === "outbound" },
          { id: "inbound", label: "Inbound", group: "Type", icon: PhoneIncoming, test: (r) => r.kind === "inbound" },
          { id: "running", label: "Running", group: "Status", test: (r) => r.status === "running" },
          { id: "draft", label: "Draft", group: "Status", test: (r) => r.status === "draft" },
          { id: "paused", label: "Paused", group: "Status", test: (r) => r.status === "paused" },
          { id: "done", label: "Done or ended", group: "Status", test: (r) => r.status === "completed" || r.status === "canceled" },
        ]}
        date={(r) => r.created}
        columns={[
          { id: "name", label: "Agent", sort: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> },
          { id: "kind", label: "Type", sort: (r) => r.kind, cell: (r) => <Badge variant="outline">{r.kind === "inbound" ? "Inbound" : "Outbound"}</Badge> },
          { id: "what", label: "What it does", sort: (r) => r.what, cell: (r) => muted(r.what) },
          { id: "voice", label: "Voice", sort: (r) => r.voice, cell: (r) => muted(r.voice) },
          { id: "line", label: "Line", sort: (r) => r.line, cell: (r) => muted(r.line) },
          { id: "status", label: "Status", sort: (r) => r.status, cell: statusBadge },
          { id: "people", label: "People", sort: (r) => r.people, cell: (r) => muted(r.people ?? "—") },
          { id: "booked", label: "Booked", sort: (r) => r.booked, cell: (r) => muted(r.booked ?? "—") },
          { id: "created", label: "Created", sort: (r) => r.created, cell: (r) => muted(r.created ? fmtDate(r.created) : "—") },
        ]}
        toolbar={(
          <>
            {!readOnly && <Button onClick={newAgent}><Plus /> New outbound agent</Button>}
            <Button variant="outline" onClick={() => setConsentOpen(true)}><ShieldCheck /> Consent and Do not call</Button>
          </>
        )}
        previewActions={(r, close) => r.agent ? (
          <>
            <Button size="sm" nativeButton={false} render={<Link href={`${base}/ai-agents/${r.agent.id}`} />}><ArrowRight /> Open</Button>
            {!readOnly && <Button size="sm" variant="outline" onClick={() => { close(); setEditing({ agent: r.agent! }); }}><Pencil /> Edit</Button>}
            {r.agent.flow && <Button size="sm" variant="outline" nativeButton={false} render={<Link href={scriptHref(r.agent.flow.id)} />}><Workflow /> Script</Button>}
            {!readOnly && r.agent.status === "draft" && (
              <Button size="sm" variant="outline" className="text-destructive" disabled={pending} onClick={() => remove(r.agent!, close)}><Trash2 /> Delete</Button>
            )}
          </>
        ) : r.inbound && (
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href={inboundHref(r.inbound.id)} />}><Bot /> Assistant settings</Button>
        )}
        preview={(r) => r.agent ? (
          <DetailList rows={[
            ["Type", "Outbound: calls your people"], ["What it does", r.what], ["Voice", r.voice], ["Status", statusBadge(r)],
            ["Script", r.agent.flow ? `${r.agent.flow.name}${r.agent.flow.published ? "" : " (not published)"}` : "None"],
            ["Calls from", r.line], ["People", String(r.people ?? 0)], ["Booked", String(r.booked ?? 0)],
            ["Personality", r.agent.about?.trim() || "The line's assistant settings"], ["Created", r.created ? fmtDate(r.created) : "—"],
          ]} />
        ) : (
          <DetailList rows={[
            ["Type", "Inbound: answers your line"], ["Voice", r.voice], ["Line", r.line],
            ["How it answers", "Greeting, rules and call tree are set in the assistant settings."],
          ]} />
        )}
        empty="No agents match."
      />

      <AgentSheet agent={editing?.agent ?? null} lines={lines} scripts={scripts} open={Boolean(editing)}
        onOpenChange={(o) => { if (!o) { setEditing(null); router.refresh(); } }} />

      <ResponsivePanel open={consentOpen} onOpenChange={setConsentOpen} id="outbound-consent" defaultWidth={720}
        title="Consent and Do not call" description="Who your agents may call, and who they never will.">
        <OutboundHome base={base} consents={consents} dnc={dnc} readOnly={readOnly} />
      </ResponsivePanel>
    </div>
  );
}
