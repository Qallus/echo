"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, CheckCircle2, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Textarea } from "@/components/ui/textarea";
import { saveOutboundAgent, type AgentInput } from "@/lib/outbound/agent-actions";
import { OUTBOUND_JOBS, type AgentLine, type AgentScript, type OutboundAgent, type OutboundJob } from "@/lib/outbound/types";
import { VOICES } from "@/lib/redial/types";
import { cn } from "@/lib/utils";

const fmtPhone = (p: string) => (/^\+1\d{10}$/.test(p) ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : p);
const NAMES = ["Ara", "Eve", "Rex", "Leo"];

// New or edit an Outbound AI Voice Agent: who it is (name, voice,
// personality), what it does (a job and its script) and the line it calls
// from. People and the calling schedule come next.
export function AgentSheet({ agent, lines, scripts, open, onOpenChange }: {
  agent: OutboundAgent | null; lines: AgentLine[]; scripts: AgentScript[];
  open: boolean; onOpenChange: (open: boolean) => void;
}) {
  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange} id="outbound-agent" defaultWidth={560}
      title={agent ? `Edit ${agent.agent_name ?? agent.name}` : "New outbound AI voice agent"}
      description={agent ? "Changes apply to its next calls." : "Your agent calls the people you give it, says it's an AI, and follows its script: follow-ups, reminders, check-ins."}>
      {/* Mounted only while open, so it starts fresh each time. */}
      {open && <AgentForm key={agent?.id ?? "new"} agent={agent} lines={lines} scripts={scripts} close={() => onOpenChange(false)} />}
    </ResponsivePanel>
  );
}

function AgentForm({ agent, lines, scripts, close }: {
  agent: OutboundAgent | null; lines: AgentLine[]; scripts: AgentScript[]; close: () => void;
}) {
  const own = lines.filter((l) => l.owner);
  const base = usePathname().startsWith("/admin") ? "/admin" : "";
  const [v, setV] = useState<AgentInput>(() => ({
    agent_name: agent?.agent_name ?? NAMES[Math.floor(Math.random() * NAMES.length)],
    voice: agent?.voice ?? own[0]?.voice ?? "ara",
    about: agent?.about ?? "",
    line_id: agent?.line_id ?? own[0]?.id ?? "",
    job: agent?.job ?? "follow_up",
    flow_id: agent?.flow_id ?? "new",
  }));
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ id: string; flowId: string } | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof AgentInput>(k: K, val: AgentInput[K]) => setV((x) => ({ ...x, [k]: val }));

  if (!own.length) {
    return (
      <div className="space-y-3 text-sm">
        <p>Your agent calls from one of your Redial lines, so people see your number. Set up a line first.</p>
        <Button nativeButton={false} render={<Link href="/setup" />}>Set up Redial</Button>
      </div>
    );
  }

  if (saved) {
    return (
      <div className="space-y-4 text-sm">
        <p className="flex items-center gap-2 font-medium"><CheckCircle2 className="size-4 text-emerald-600" /> {agent ? "Saved." : `${v.agent_name} is ready as a draft.`}</p>
        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
          <li>Check the script: what {v.agent_name} says and the outcomes it records, then publish it.</li>
          <li>Open the agent: add the people to call, set its calling hours, then launch.</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          {!agent && <Button nativeButton={false} render={<Link href={`${base}/ai-agents/${saved.id}`} />}><ArrowRight /> Open the agent</Button>}
          <Button variant="outline" nativeButton={false} render={<Link href={`/call-tree/${saved.flowId}`} />}><Workflow /> Open the script</Button>
          <Button variant="outline" onClick={close}>Done</Button>
        </div>
      </div>
    );
  }

  const script = scripts.find((s) => s.id === v.flow_id);
  return (
    <form className="space-y-5" onSubmit={(e) => {
      e.preventDefault();
      setError("");
      start(async () => {
        const r = await saveOutboundAgent(agent?.id ?? null, v);
        if (r.error || !r.id || !r.flowId) { setError(r.error ?? "Couldn't save."); return; }
        setSaved({ id: r.id, flowId: r.flowId });
      });
    }}>
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Who it is</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="agent-name">Name</Label>
            <Input id="agent-name" value={v.agent_name} maxLength={40} onChange={(e) => set("agent_name", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Voice</Label>
            <Pick label="Voice" value={v.voice} onChange={(x) => set("voice", x)} options={VOICES.map((o) => ({ value: o.id, label: `${o.label} · ${o.detail}` }))} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="agent-about">Personality and what to know <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <Textarea id="agent-about" rows={4} maxLength={2000} value={v.about} onChange={(e) => set("about", e.target.value)}
            placeholder="Upbeat and relaxed. We're a family-run roofing company in Phoenix; we do repairs, inspections and full replacements. Never quote prices." />
          <p className="text-xs text-muted-foreground">Empty uses the line&apos;s assistant settings. Every agent says it&apos;s an AI and offers an opt-out on every call.</p>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">What it does</h3>
        <div role="radiogroup" aria-label="What it does" className="grid gap-2 sm:grid-cols-2">
          {OUTBOUND_JOBS.map((j) => (
            <button key={j.id} type="button" role="radio" aria-checked={v.job === j.id} onClick={() => set("job", j.id as OutboundJob)}
              className={cn("rounded-xl border p-3 text-left transition-colors hover:bg-muted/40", v.job === j.id && "border-foreground bg-muted/40")}>
              <span className="block text-sm font-medium">{j.label}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{j.detail}</span>
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <Label>Script</Label>
          <Pick label="Script" value={v.flow_id} onChange={(x) => set("flow_id", x)} options={[
            { value: "new", label: "New script from this job's template" },
            ...scripts.map((s) => ({ value: s.id, label: s.published ? s.name : `${s.name} (not published)` })),
          ]} />
          <p className="text-xs text-muted-foreground">
            {v.flow_id === "new" ? "A ready-made script for this job, which you can change in the Call Tree builder." : script && !script.published ? "Publish this script before the agent can call." : "The script decides what it says and the outcomes it records."}
          </p>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Calls from</h3>
        <Pick label="Calls from" value={v.line_id} onChange={(x) => set("line_id", x)} options={own.map((l) => ({ value: l.id, label: `${l.label} · ${fmtPhone(l.number)}` }))} />
        <p className="text-xs text-muted-foreground">People see this number. If they call it back, your line&apos;s inbound assistant answers.</p>
      </section>

      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={close}>Cancel</Button>
        <Button type="submit" disabled={pending || !v.agent_name.trim()}>{pending ? "Saving…" : agent ? "Save" : "Create agent"}</Button>
      </div>
    </form>
  );
}
