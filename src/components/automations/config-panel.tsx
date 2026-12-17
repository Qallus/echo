"use client";

import { AlertTriangle, Copy, Trash2 } from "lucide-react";
import { BlockBadge } from "@/components/automations/block-icon";
import { CallBlockForm } from "@/components/automations/call-form";
import { FieldInput } from "@/components/automations/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pick } from "@/components/ui/pick";
import { Textarea } from "@/components/ui/textarea";
import { BLOCKS, CHANNELS, isTrigger, notRunning } from "@/lib/automations/blocks";
import { newId } from "@/lib/automations/build";
import { callKind } from "@/lib/automations/call-blocks";
import { GEMINI_VOICES, XAI_VOICES } from "@/lib/flows/voices";
import { useDefaultVoice } from "@/lib/studio/default-voice";
import { outLabel, outputsOf, type Automation, type AutoNode, type Issue, type Settings } from "@/lib/automations/schema";
import { cn } from "@/lib/utils";

// The right panel: the selected block's label, settings and where each output
// goes; with nothing selected, the automation's own settings.

export function ConfigPanel({ automation, selected, issues, onChange, onSelect }: {
  automation: Automation; selected: AutoNode | null; issues: Issue[];
  onChange: (update: (a: Automation) => Automation) => void; onSelect: (id: string | null) => void;
}) {
  if (!selected) return <AutomationSettings automation={automation} issues={issues} onChange={onChange} onSelect={onSelect} />;
  return <BlockSettings key={selected.id} automation={automation} node={selected} issues={issues.filter((i) => i.node === selected.id)} onChange={onChange} onSelect={onSelect} />;
}

function Heading({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Configuration</p>
      <p className="text-base font-semibold">{title}</p>
      <p className="text-sm text-muted-foreground">{sub}</p>
    </div>
  );
}

export function IssueList({ issues, onSelect }: { issues: Issue[]; onSelect?: (id: string | null) => void }) {
  if (!issues.length) return null;
  return (
    <ul className="space-y-1.5">
      {issues.map((i, k) => (
        <li key={k}>
          <button type="button" disabled={!onSelect || !i.node} onClick={() => i.node && onSelect?.(i.node)}
            className={cn("flex w-full items-start gap-2 rounded-md border px-2.5 py-2 text-left text-xs", i.level === "error" ? "border-destructive/40 bg-destructive/5" : "bg-muted/40", onSelect && i.node && "hover:bg-muted")}>
            <AlertTriangle className={cn("mt-0.5 size-3.5 shrink-0", i.level === "error" ? "text-destructive" : "text-amber-500")} />
            <span>{i.message}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function AutomationSettings({ automation, issues, onChange, onSelect }: { automation: Automation; issues: Issue[]; onChange: (u: (a: Automation) => Automation) => void; onSelect: (id: string | null) => void }) {
  const s = automation.settings;
  const set = (patch: Partial<Settings>) => onChange((a) => ({ ...a, settings: { ...a.settings, ...patch } }));
  const counts = CHANNELS.map((c) => [c.label, automation.nodes.filter((n) => BLOCKS[n.type].channel === c.id).length] as const).filter(([, n]) => n);
  const phone = callKind(automation.nodes);
  const call = (s.call ?? {}) as { recording?: string; onUnconnected?: string; voice?: { provider: "gemini" | "xai"; id: string } };
  const defaultVoice = useDefaultVoice();
  const setCall = (patch: Record<string, unknown>) => set({ call: { ...(s.call ?? {}), ...patch } });
  return (
    <div className="space-y-5 p-4">
      <Heading title="Automation settings" sub="Select a block on the canvas to change it." />
      <label className="block space-y-1.5"><span className="text-sm font-medium">Name</span>
        <Input value={automation.name} maxLength={80} onChange={(e) => onChange((a) => ({ ...a, name: e.target.value }))} />
      </label>
      <label className="block space-y-1.5"><span className="text-sm font-medium">What it does</span>
        <Textarea rows={2} maxLength={500} value={s.description} onChange={(e) => set({ description: e.target.value })} placeholder="Follow up with every new lead within a minute." />
      </label>
      <label className="block space-y-1.5"><span className="text-sm font-medium">Time zone</span>
        <Input value={s.timezone} maxLength={60} onChange={(e) => set({ timezone: e.target.value })} placeholder="America/Phoenix" />
        <span className="block text-xs text-muted-foreground">{phone ? "For times the AI reads out and books." : <>For waits like &quot;until 9:00&quot;. Quiet hours use each contact&apos;s own time zone when it&apos;s known.</>}</span>
      </label>
      {phone ? (
        <>
          <div className="space-y-1.5">
            <span className="text-sm font-medium">AI voice</span>
            <Pick label="AI voice" value={call.voice ? `${call.voice.provider}:${call.voice.id}` : ""}
              onChange={(v) => { const [provider, id] = v.split(":"); setCall({ voice: v ? { provider, id } : undefined }); }}
              options={[
                { value: "", label: "Standard phone voice" },
                ...XAI_VOICES.map((x) => ({ value: `xai:${x.id}`, label: `${x.label} (xAI, your AI receptionist's voices)` })),
                ...GEMINI_VOICES.map((id) => ({ value: `gemini:${id}`, label: `${id} (Gemini)` })),
              ]} />
            {defaultVoice && (defaultVoice.provider === "gemini" || defaultVoice.provider === "xai") && call.voice?.id !== defaultVoice.voice && (
              <button type="button" className="text-xs font-medium underline underline-offset-2" onClick={() => setCall({ voice: { provider: defaultVoice.provider, id: defaultVoice.voice } })}>
                Use your default voice ({defaultVoice.voice})
              </button>
            )}
            <span className="block text-xs text-muted-foreground">When you publish, greetings, menus and short phrases are made into clips in this voice and saved in Sound Studio. Text with {"{{…}}"} is read live in the closest matching voice.</span>
          </div>
          {phone === "inbound" && (
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Record calls</span>
              <Pick label="Record calls" value={call.recording ?? "off"} onChange={(v) => setCall({ recording: v })}
                options={[{ value: "off", label: "Off" }, { value: "all", label: "The whole call" }, { value: "after_connect", label: "Once someone answers" }]} />
            </div>
          )}
          <div className="space-y-1.5">
            <span className="text-sm font-medium">When an output isn&apos;t connected</span>
            <Pick label="When an output isn't connected" value={call.onUnconnected ?? "ai_or_voicemail"} onChange={(v) => setCall({ onUnconnected: v })}
              options={[{ value: "ai_or_voicemail", label: "Your AI assistant (or voicemail without AI minutes)" }, { value: "voicemail", label: "Voicemail" }, { value: "goodbye", label: "Say goodbye and hang up" }]} />
          </div>
          <p className="text-xs text-muted-foreground">A phone call automation runs while someone is on the call. To follow up afterwards with texts or emails, add a Start automation block.</p>
        </>
      ) : (<>
      <div className="space-y-1.5">
        <span className="text-sm font-medium">Quiet hours (no marketing texts or calls)</span>
        <div className="flex items-center gap-2 text-sm">
          <Input value={s.quietFrom} maxLength={5} onChange={(e) => set({ quietFrom: e.target.value })} className="w-20" aria-label="Quiet from" />
          <span className="text-muted-foreground">to</span>
          <Input value={s.quietTo} maxLength={5} onChange={(e) => set({ quietTo: e.target.value })} className="w-20" aria-label="Quiet until" />
        </div>
      </div>
      <div className="space-y-1.5">
        <span className="text-sm font-medium">Can someone go through it again?</span>
        <Pick label="Re-entry" value={s.reentry} onChange={(v) => set({ reentry: v as Settings["reentry"] })}
          options={[{ value: "once", label: "No, once per person" }, { value: "after_days", label: "Yes, after some days" }, { value: "always", label: "Yes, every time the trigger happens" }]} />
        {s.reentry === "after_days" && (
          <label className="flex items-center gap-2 text-sm">After <Input type="number" min={1} max={365} value={s.reentryDays} onChange={(e) => set({ reentryDays: Math.max(1, Number(e.target.value) || 1) })} className="w-20" /> days</label>
        )}
      </div>
      <label className="block space-y-1.5"><span className="text-sm font-medium">Most messages per person per day</span>
        <Input type="number" min={1} max={20} value={s.dailyCap} onChange={(e) => set({ dailyCap: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} className="w-24" />
        <span className="block text-xs text-muted-foreground">Across all your automations. Extra messages wait for the next day.</span>
      </label>
      <label className="block space-y-1.5"><span className="text-sm font-medium">Email &quot;from&quot; name</span>
        <Input value={s.fromName} maxLength={80} onChange={(e) => set({ fromName: e.target.value })} placeholder="Your name or business" />
      </label>
      </>)}
      {counts.length > 0 && <p className="text-xs text-muted-foreground">{automation.nodes.length} {automation.nodes.length === 1 ? "block" : "blocks"} · {counts.map(([l, n]) => `${l} ${n}`).join(" · ")}</p>}
      <div className="space-y-2">
        <p className="text-sm font-medium">Checks</p>
        {issues.length ? <IssueList issues={issues} onSelect={onSelect} /> : <p className="text-sm text-muted-foreground">No problems found.</p>}
      </div>
    </div>
  );
}

function BlockSettings({ automation, node, issues, onChange, onSelect }: {
  automation: Automation; node: AutoNode; issues: Issue[]; onChange: (u: (a: Automation) => Automation) => void; onSelect: (id: string | null) => void;
}) {
  const update = (patch: (n: AutoNode) => AutoNode) => onChange((a) => ({ ...a, nodes: a.nodes.map((n) => (n.id === node.id ? patch(n) : n)) }));
  // New settings; connections from outputs the block no longer has are dropped.
  const setField = (key: string, value: unknown) => update((n) => {
    const config = { ...n.config, [key]: value };
    const outs = outputsOf({ ...n, config });
    return { ...n, config, next: Object.fromEntries(Object.entries(n.next).filter(([out]) => outs.includes(out))) };
  });
  const def = BLOCKS[node.type];
  const others = automation.nodes.filter((n) => n.id !== node.id && !isTrigger(n.type));
  const outs = outputsOf(node);

  return (
    <div className="space-y-5 p-4">
      <div className="flex items-start gap-3">
        <BlockBadge type={node.type} />
        <Heading title={def.label} sub={def.description} />
      </div>
      {notRunning(node) && <p className="rounded-md border border-dashed px-2.5 py-2 text-xs text-muted-foreground">Coming soon: {notRunning(node)} can be set up now, but the automation can&apos;t be published until it&apos;s running (or until you change or remove it).</p>}
      <label className="block space-y-1.5"><span className="text-sm font-medium">Block label</span>
        <Input value={node.label} maxLength={80} onChange={(e) => update((n) => ({ ...n, label: e.target.value }))} />
      </label>

      {def.callForm
        ? <CallBlockForm form={def.callForm} nodeId={node.id} config={node.config} onChange={(config) => update((n) => {
          const outs = outputsOf({ ...n, config });
          return { ...n, config, next: Object.fromEntries(Object.entries(n.next).filter(([out]) => outs.includes(out))) };
        })} />
        : def.fields.map((f) => <FieldInput key={f.key} field={f} value={node.config[f.key]} onChange={(v) => setField(f.key, v)} />)}

      {outs.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Where each output goes</p>
          {outs.map((out) => (
            <div key={out} className="grid grid-cols-[7rem_1fr] items-center gap-2 text-sm">
              <span className="truncate text-muted-foreground" title={outLabel(node, out)}>{outLabel(node, out)}</span>
              <Pick label={`Where "${outLabel(node, out)}" goes`} value={node.next[out] ?? ""} onChange={(v) => update((n) => {
                const next = { ...n.next };
                if (v) next[out] = v; else delete next[out];
                return { ...n, next };
              })} options={[{ value: "", label: "Not connected (ends)" }, ...others.map((o) => ({ value: o.id, label: o.label || BLOCKS[o.type].label }))]} />
            </div>
          ))}
        </div>
      )}

      {issues.length > 0 && <div className="space-y-2"><p className="text-sm font-medium">Checks</p><IssueList issues={issues} /></div>}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => {
          const id = newId(node.type, automation.nodes.map((n) => n.id));
          onChange((a) => ({ ...a, nodes: [...a.nodes, { ...node, id, label: `${node.label || def.label} (copy)`.slice(0, 80), pos: [node.pos[0] + 40, node.pos[1] + 40], next: {} }] }));
          onSelect(id);
        }}><Copy /> Duplicate</Button>
        <Button variant="destructive" size="sm" onClick={() => {
          onChange((a) => ({ ...a, nodes: a.nodes.filter((n) => n.id !== node.id).map((n) => ({ ...n, next: Object.fromEntries(Object.entries(n.next).filter(([, to]) => to !== node.id)) })) }));
          onSelect(null);
        }}><Trash2 /> Delete block</Button>
      </div>
    </div>
  );
}
