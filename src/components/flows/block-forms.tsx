"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ExternalLink, Plus, Upload, X } from "lucide-react";
import { useBuilder } from "@/components/flows/builder-context";
import { AudioPlayer } from "@/components/studio/audio-player";
import { Button } from "@/components/ui/button";
import { Pick } from "@/components/ui/pick";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { OFFERS_OPT_OUT, OUTCOMES, SAYS_AI, type BlockType } from "@/lib/flows/schema";
import { GUARDRAILS } from "@/lib/redial/assistant-options";
import { VOICES } from "@/lib/redial/types";
import { kindLabel } from "@/lib/studio/types";
import { cn } from "@/lib/utils";

// Settings forms for the main Call Tree blocks. Each form edits the block's
// `config` object; blocks without a form here are edited as JSON.

type Config = Record<string, unknown>;
type FormProps = { config: Config; onChange: (c: Config) => void; nodeId?: string };
type Prompt = { audioId?: string; text?: string };

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "*", "#"];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <span className="block text-sm font-medium">{label}</span>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 rounded-md border bg-muted/40 p-0.5" role="radiogroup">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={cn("flex-1 rounded px-2 py-1 text-xs font-medium", value === v ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>{label}</button>
      ))}
    </div>
  );
}

const num = (v: string, min: number, max: number, fallback: number) => Math.max(min, Math.min(max, Math.round(Number(v)) || fallback));

// What the caller hears: a Sound Studio clip, or text read aloud.
export function PromptField({ label, value, onChange, optional }: { label: string; value: Prompt | undefined; onChange: (p: Prompt | undefined) => void; optional?: boolean }) {
  const { recordings } = useBuilder();
  const mode = value?.audioId !== undefined ? "audio" : "text";
  const clip = recordings.find((r) => r.id === value?.audioId);
  const sorted = [...recordings].sort((a, b) => Number(!["greeting", "ivr", "extension"].includes(a.kind)) - Number(!["greeting", "ivr", "extension"].includes(b.kind)));
  return (
    <Field label={label}>
      {optional && (
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Play something first</span>
          <Switch checked={Boolean(value)} onCheckedChange={(on) => onChange(on ? { text: "" } : undefined)} />
        </label>
      )}
      {(!optional || value) && (
        <div className="space-y-2">
          <Seg value={mode} options={[["text", "Read aloud"], ["audio", "Recording"]]} onChange={(m) => onChange(m === "audio" ? { audioId: sorted[0]?.id ?? "" } : { text: "" })} />
          {mode === "text" ? (
            <Textarea rows={3} maxLength={1000} value={value?.text ?? ""} onChange={(e) => onChange({ text: e.target.value })} placeholder="Thanks for calling. For sales, press 1." />
          ) : recordings.length ? (
            <>
              <Pick label="Recording" value={value?.audioId ?? ""} onChange={(v) => onChange({ audioId: v })}
                options={[...(!clip ? [{ value: "", label: "Choose a recording" }] : []), ...sorted.map((r) => ({ value: r.id, label: [r.name, kindLabel(r.kind), r.ai_voice, r.extension && `Ext ${r.extension}`].filter(Boolean).join(" · ") }))]} />
              {clip?.url && <AudioPlayer src={clip.url} downloadName={clip.name} compact />}
            </>
          ) : (
            <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">No recordings yet. Make one in the Sound Studio, then pick it here.</p>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {mode === "text" && value?.text?.trim() && !value.text.includes("{{") && (
              <Link href={`/studio?tab=studio&kind=greeting&name=${encodeURIComponent(label)}&script=${encodeURIComponent(value.text.trim())}`} target="_blank"
                className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline">
                Make a clip from these words <ExternalLink className="size-3" />
              </Link>
            )}
            <Link href="/studio?tab=studio" target="_blank" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              Open the Sound Studio <ExternalLink className="size-3" />
            </Link>
          </div>
        </div>
      )}
    </Field>
  );
}

function SayForm({ config, onChange }: FormProps) {
  return (
    <div className="space-y-4">
      <PromptField label="What callers hear" value={config.prompt as Prompt} onChange={(p) => onChange({ ...config, prompt: p })} />
      <Field label="Play it">
        <Pick label="Play it" value={String(config.loop ?? 1)} onChange={(v) => onChange({ ...config, loop: Number(v) })}
          options={[1, 2, 3].map((n) => ({ value: String(n), label: n === 1 ? "Once" : `${n} times` }))} />
      </Field>
    </div>
  );
}

type Option = { out: string; key?: string; speech?: string[] };
function GatherForm({ config, onChange }: FormProps) {
  const options = (config.options as Option[]) ?? [];
  const input = (config.input as string[]) ?? ["dtmf"];
  const speech = input.includes("speech");
  const setOptions = (o: Option[]) => onChange({ ...config, options: o });
  const freshOut = () => { for (let i = options.length + 1; ; i++) if (!options.some((o) => o.out === `option_${i}`)) return `option_${i}`; };
  const freeKey = KEYS.find((k) => !options.some((o) => o.key === k));
  return (
    <div className="space-y-4">
      <PromptField label="Menu prompt" value={config.prompt as Prompt} onChange={(p) => onChange({ ...config, prompt: p })} />
      <Field label="Callers can">
        <Seg value={speech ? (input.includes("dtmf") ? "both" : "speech") : "dtmf"} options={[["dtmf", "Press keys"], ["speech", "Speak"], ["both", "Either"]]}
          onChange={(v) => onChange({ ...config, input: v === "both" ? ["dtmf", "speech"] : [v] })} />
      </Field>
      <Field label="Options" hint={speech ? "Spoken words are matched with Twilio speech recognition. Separate words with commas." : undefined}>
        <div className="space-y-2">
          {options.map((o, i) => (
            <div key={o.out} className="flex items-start gap-2">
              {input.includes("dtmf") && (
                <Pick label="Key" className="w-16 shrink-0" value={o.key ?? ""} onChange={(v) => setOptions(options.map((x, k) => (k === i ? { ...x, key: v || undefined } : x)))}
                  options={[{ value: "", label: "–" }, ...KEYS.map((k) => ({ value: k, label: k, disabled: k !== o.key && options.some((x) => x.key === k) }))]} />
              )}
              {speech && (
                <Input aria-label="Spoken words" placeholder="sales, buy" value={(o.speech ?? []).join(", ")}
                  onChange={(e) => setOptions(options.map((x, k) => (k === i ? { ...x, speech: e.target.value.split(",").map((w) => w.trim()).filter(Boolean).slice(0, 10) } : x)))} />
              )}
              <span className="flex-1 truncate pt-2 text-xs text-muted-foreground" title={o.out}>{o.out.replace(/_/g, " ")}</span>
              <Button variant="ghost" size="icon-sm" aria-label="Remove option" onClick={() => setOptions(options.filter((_, k) => k !== i))}><X /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" disabled={options.length >= 12} onClick={() => setOptions([...options, { out: freshOut(), key: input.includes("dtmf") ? freeKey : undefined, speech: speech ? [] : undefined }])}><Plus /> Add option</Button>
        </div>
      </Field>
      <Field label="Wait for an answer">
        <Pick label="Wait for an answer" value={String(config.timeout ?? 5)} onChange={(v) => onChange({ ...config, timeout: Number(v) })}
          options={[3, 5, 8, 10, 15].map((s) => ({ value: String(s), label: `${s} seconds` }))} />
      </Field>
      <label className="flex items-center justify-between gap-3 rounded-lg border p-3">
        <span><span className="block text-sm font-medium">Dial an extension at any time</span><span className="block text-xs text-muted-foreground">Callers can type an extension (like 101) instead of choosing an option.</span></span>
        <Switch checked={Boolean(config.extensions)} onCheckedChange={(v) => onChange({ ...config, extensions: v })} />
      </label>
    </div>
  );
}

const VARIABLES = [
  ["trigger.call.from", "Caller's number"], ["trigger.call.callerName", "Caller ID name"], ["trigger.call.city", "Caller's city"],
  ["trigger.call.to", "Number they called"],
] as const;
const OPS = [["equals", "is"], ["contains", "contains"], ["matches", "matches pattern"], ["gt", "is more than"], ["lt", "is less than"], ["empty", "is empty"]] as const;
type Rule = { out: string; variable: string; op: string; value: string };
function SplitForm({ config, onChange }: FormProps) {
  const rules = (config.rules as Rule[]) ?? [];
  const set = (r: Rule[]) => onChange({ ...config, rules: r });
  const freshOut = () => { for (let i = rules.length + 1; ; i++) if (!rules.some((r) => r.out === `rule_${i}`)) return `rule_${i}`; };
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Rules are checked in order. The first that matches decides where the call goes; otherwise it takes &ldquo;No match&rdquo;.</p>
      {rules.map((r, i) => (
        <div key={r.out} className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between"><span className="text-xs font-medium text-muted-foreground">Rule {i + 1}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Remove rule" disabled={rules.length === 1} onClick={() => set(rules.filter((_, k) => k !== i))}><X /></Button></div>
          <Input list="flow-variables" aria-label="Value to check" value={r.variable} onChange={(e) => set(rules.map((x, k) => (k === i ? { ...x, variable: e.target.value } : x)))} />
          <Pick label="Comparison" value={r.op} onChange={(v) => set(rules.map((x, k) => (k === i ? { ...x, op: v } : x)))} options={OPS.map(([v, l]) => ({ value: v, label: l }))} />
          {r.op !== "empty" && <Input aria-label="Compare with" value={r.value} onChange={(e) => set(rules.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))} placeholder={r.op === "matches" ? "^\\+1480" : "+14805550142"} />}
        </div>
      ))}
      <datalist id="flow-variables">{VARIABLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</datalist>
      <Button variant="outline" size="sm" disabled={rules.length >= 20} onClick={() => set([...rules, { out: freshOut(), variable: "trigger.call.from", op: "contains", value: "" }])}><Plus /> Add rule</Button>
    </div>
  );
}

const DAYS = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]] as const;
const ZONES = ["America/Phoenix", "America/Los_Angeles", "America/Denver", "America/Chicago", "America/New_York", "America/Anchorage", "Pacific/Honolulu", "America/Puerto_Rico", "UTC"];
// Open hours per weekday (Business hours and AI book).
function WeekEditor({ week, onChange }: { week: Record<string, [string, string]>; onChange: (w: Record<string, [string, string]>) => void }) {
  const setDay = (d: string, v: [string, string] | null) => {
    const next = { ...week };
    if (v) next[d] = v; else delete next[d];
    onChange(next);
  };
  return (
    <div className="space-y-1.5">
      {DAYS.map(([d, label]) => {
        const h = week[d];
        return (
          <div key={d} className="space-y-1.5 rounded-lg border px-3 py-2 text-sm">
            <div className="flex items-center gap-3">
              <span className="flex-1">{label}</span>
              {!h && <span className="text-xs text-muted-foreground">Closed</span>}
              <Switch checked={Boolean(h)} onCheckedChange={(on) => setDay(d, on ? ["08:00", "17:00"] : null)} aria-label={`Open on ${label}`} />
            </div>
            {h && (
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
                <Input type="time" aria-label={`${label} opens`} value={h[0]} onChange={(e) => setDay(d, [e.target.value, h[1]])} className="h-8 min-w-0 px-1.5 text-xs md:text-xs" />
                <span className="text-xs text-muted-foreground">to</span>
                <Input type="time" aria-label={`${label} closes`} value={h[1]} onChange={(e) => setDay(d, [h[0], e.target.value])} className="h-8 min-w-0 px-1.5 text-xs md:text-xs" />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function HoursForm({ config, onChange }: FormProps) {
  const week = (config.week as Record<string, [string, string]>) ?? {};
  const holidays = (config.holidays as string[]) ?? [];
  const tz = String(config.tz ?? "America/Phoenix");
  return (
    <div className="space-y-4">
      <Field label="Time zone">
        <Pick label="Time zone" value={tz} onChange={(v) => onChange({ ...config, tz: v })}
          options={[...(!ZONES.includes(tz) ? [{ value: tz, label: tz }] : []), ...ZONES.map((z) => ({ value: z, label: z.replace(/_/g, " ") }))]} />
      </Field>
      <Field label="Open hours">
        <WeekEditor week={week} onChange={(w) => onChange({ ...config, week: w })} />
      </Field>
      <Field label="Holidays" hint="On these dates the call takes the Holiday output.">
        <div className="space-y-1.5">
          {holidays.map((h, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input type="date" value={h} aria-label="Holiday date" onChange={(e) => onChange({ ...config, holidays: holidays.map((x, k) => (k === i ? e.target.value : x)) })} className="h-8" />
              <Button variant="ghost" size="icon-sm" aria-label="Remove holiday" onClick={() => onChange({ ...config, holidays: holidays.filter((_, k) => k !== i) })}><X /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" disabled={holidays.length >= 60} onClick={() => onChange({ ...config, holidays: [...holidays, new Date().toISOString().slice(0, 10)] })}><Plus /> Add holiday</Button>
        </div>
      </Field>
    </div>
  );
}

type Target = { directoryId?: string; extensionId?: string; number?: string; owner?: true };
// One person or number to ring: My phones, an extension, a Directory contact or a number.
function TargetEditor({ target: t, onChange, onRemove }: { target: Target; onChange: (t: Target) => void; onRemove?: () => void }) {
  const { directory, extensions, lines } = useBuilder();
  const lineLabel = (id: string) => (lines.length > 1 ? ` · ${lines.find((l) => l.id === id)?.label ?? ""}` : "");
  const kind = t.owner ? "owner" : t.extensionId !== undefined ? "extension" : t.directoryId !== undefined ? "directory" : "number";
  return (
    <>
      <div className="flex items-center gap-2">
        <div className="flex-1"><Seg value={kind} options={[["owner", "My phones"], ["extension", "Extension"], ["directory", "Directory"], ["number", "Number"]]}
          onChange={(k) => onChange(k === "owner" ? { owner: true as const } : k === "extension" ? { extensionId: extensions[0]?.id ?? "" } : k === "directory" ? { directoryId: directory[0]?.id ?? "" } : { number: "" })} /></div>
        {onRemove && <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={onRemove}><X /></Button>}
      </div>
      {kind === "owner" ? (
        <p className="text-xs text-muted-foreground">Your cell (the line&apos;s ring-my-phone number) and your desk phones ring together. Calls are recorded and transcribed when the line records calls.</p>
      ) : kind === "extension" ? (
        extensions.length ? (
          <Pick label="Extension" value={t.extensionId ?? ""} onChange={(v) => onChange({ extensionId: v })}
            options={extensions.map((x) => ({ value: x.id, label: `${x.ext} · ${x.name}${lineLabel(x.lineId)}` }))} />
        ) : <p className="text-xs text-muted-foreground">No extensions yet. Add them with the Extensions button at the top.</p>
      ) : kind === "directory" ? (
        directory.length ? (
          <Pick label="Directory contact" value={t.directoryId ?? ""} onChange={(v) => onChange({ directoryId: v })}
            options={directory.map((d) => ({ value: d.id, label: `${d.label}${lineLabel(d.lineId)}` }))} />
        ) : <p className="text-xs text-muted-foreground">No Directory contacts yet. Add them in Calls → Directory.</p>
      ) : (
        <Input inputMode="tel" placeholder="+14805550142" value={t.number ?? ""} onChange={(e) => onChange({ number: e.target.value.replace(/[^\d+]/g, "") })} aria-label="Number to ring" />
      )}
    </>
  );
}

function ConnectForm({ config, onChange }: FormProps) {
  const { directory, extensions } = useBuilder();
  const targets = (config.targets as Target[]) ?? [];
  const set = (t: Target[]) => onChange({ ...config, targets: t });
  return (
    <div className="space-y-4">
      <Field label="Who to ring">
        <div className="space-y-2">
          {targets.map((t, i) => (
            <div key={i} className="space-y-2 rounded-lg border p-2.5">
              <TargetEditor target={t} onChange={(n) => set(targets.map((x, j) => (j === i ? n : x)))} onRemove={() => set(targets.filter((_, j) => j !== i))} />
            </div>
          ))}
          <Button variant="outline" size="sm" disabled={targets.length >= 10} onClick={() => set([...targets, extensions[0] ? { extensionId: extensions[0].id } : directory[0] ? { directoryId: directory[0].id } : { number: "" }])}><Plus /> Add who to ring</Button>
        </div>
      </Field>
      {targets.length > 1 && (
        <Field label="Ring">
          <Seg value={String(config.mode ?? "one")} options={[["all", "All at once"], ["order", "In order"], ["one", "First only"]]} onChange={(v) => onChange({ ...config, mode: v })} />
        </Field>
      )}
      <Field label="Ring for">
        <Pick label="Ring for" value={String(config.ringSeconds ?? 20)} onChange={(v) => onChange({ ...config, ringSeconds: Number(v) })}
          options={[10, 15, 20, 25, 30, 45, 60].map((s) => ({ value: String(s), label: `${s} seconds` }))} />
      </Field>
      <Field label="Whisper" hint="Said privately to the person who answers, before the caller is connected.">
        <Input maxLength={300} value={String(config.whisper ?? "")} placeholder="Call from the main menu, Sales." onChange={(e) => onChange({ ...config, whisper: e.target.value || undefined })} />
      </Field>
    </div>
  );
}

function VoicemailForm({ config, onChange }: FormProps) {
  return (
    <div className="space-y-4">
      <PromptField label="Greeting" optional value={config.prompt as Prompt | undefined} onChange={(p) => onChange({ ...config, prompt: p })} />
      <Field label="Longest message">
        <Pick label="Longest message" value={String(config.maxSeconds ?? 120)} onChange={(v) => onChange({ ...config, maxSeconds: num(v, 10, 300, 120) })}
          options={[30, 60, 120, 180, 300].map((s) => ({ value: String(s), label: s < 60 ? `${s} seconds` : `${s / 60} ${s === 60 ? "minute" : "minutes"}` }))} />
      </Field>
      <label className="flex items-center justify-between gap-3 rounded-lg border p-3">
        <span><span className="block text-sm font-medium">Transcribe with Echo</span><span className="block text-xs text-muted-foreground">Read the message instead of listening.</span></span>
        <Switch checked={config.transcribe !== false} onCheckedChange={(v) => onChange({ ...config, transcribe: v })} />
      </label>
    </div>
  );
}

function HangupForm({ config, onChange }: FormProps) {
  return <PromptField label="Goodbye message" optional value={config.prompt as Prompt | undefined} onChange={(p) => onChange({ ...config, prompt: p })} />;
}

const TOGGLE = "flex items-center justify-between gap-3 rounded-lg border p-3";
const VARS_HINT = "Use {{call.from}} (the caller's number), {{call.callerName}}, {{flow.contact_name}}, {{flow.company}} and {{line.number}}.";

function CrmUpdateForm({ config, onChange }: FormProps) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">Logs the call on the caller&apos;s record in Admin → Contacts. Works for staff call trees only.</p>
      <label className={TOGGLE}>
        <span><span className="block text-sm font-medium">Add new callers as leads</span><span className="block text-xs text-muted-foreground">Callers who aren&apos;t in the CRM yet are added to Admin → Leads.</span></span>
        <Switch checked={config.createLead !== false} onCheckedChange={(v) => onChange({ ...config, createLead: v })} />
      </label>
      <Field label="Interest" hint="Shown on the lead, e.g. Sales or Residential.">
        <Input maxLength={200} value={String(config.interest ?? "")} onChange={(e) => onChange({ ...config, interest: e.target.value || undefined })} />
      </Field>
      <Field label="Note on the record" hint={VARS_HINT}>
        <Textarea rows={3} maxLength={1000} value={String(config.note ?? "")} placeholder="Called the main line and chose Sales." onChange={(e) => onChange({ ...config, note: e.target.value })} />
      </Field>
      <Field label="Tags" hint="Separate with commas.">
        <Input value={((config.tags as string[]) ?? []).join(", ")} onChange={(e) => onChange({ ...config, tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 10) })} />
      </Field>
    </div>
  );
}

function MessageForm({ config, onChange }: FormProps) {
  const sms = config.channel !== "email";
  return (
    <div className="space-y-4">
      <label className={TOGGLE}>
        <span><span className="block text-sm font-medium">Send</span><span className="block text-xs text-muted-foreground">Turn off until the number is registered for business texting (A2P 10DLC).</span></span>
        <Switch checked={config.enabled !== false} onCheckedChange={(v) => onChange({ ...config, enabled: v })} />
      </label>
      <Field label="Send by"><Seg value={sms ? "sms" : "email"} options={[["sms", "Text"], ["email", "Email"]]} onChange={(v) => onChange({ ...config, channel: v })} /></Field>
      <Field label="To" hint={sms ? "{{call.from}} texts the caller. Or a number like +14805550142." : "One or more email addresses, separated by commas."}>
        <Input maxLength={200} value={String(config.to ?? "")} placeholder={sms ? "{{call.from}}" : "you@company.com"} onChange={(e) => onChange({ ...config, to: e.target.value })} />
      </Field>
      {!sms && (
        <Field label="Subject"><Input maxLength={200} value={String(config.subject ?? "")} placeholder="Missed call from {{call.from}}" onChange={(e) => onChange({ ...config, subject: e.target.value || undefined })} /></Field>
      )}
      <Field label="Message" hint={VARS_HINT}>
        <Textarea rows={4} maxLength={1600} value={String(config.body ?? "")} onChange={(e) => onChange({ ...config, body: e.target.value })} />
      </Field>
      {sms && <p className="text-xs text-muted-foreground">Texts come from this line&apos;s number. People who replied STOP are skipped. Email includes a link to the call.</p>}
    </div>
  );
}

function DirectoryForm({ config, onChange }: FormProps) {
  return (
    <div className="space-y-4">
      <PromptField label="What the caller hears" value={config.prompt as Prompt | undefined} onChange={(p) => onChange({ ...config, prompt: p })} optional />
      <p className="text-xs text-muted-foreground">The caller says a name. It&apos;s matched to you, the people you share the line with, your extensions and Directory contacts (first name, last name or both), then that person&apos;s phone rings.</p>
      <Field label="Before connecting" hint="{{name}} is the person found. Made into a clip for each person in the call tree's AI voice when you publish.">
        <Input maxLength={300} value={String(config.connecting ?? "Connecting you to {{name}}.")} onChange={(e) => onChange({ ...config, connecting: e.target.value })} />
      </Field>
      <Field label="When no one matches" hint="Said before asking again. After two tries the call goes to the Not found output.">
        <Input maxLength={300} value={String(config.notFound ?? "Sorry, I didn't catch that name.")} onChange={(e) => onChange({ ...config, notFound: e.target.value })} />
      </Field>
      <Field label="Ring for">
        <Pick label="Ring for" value={String(config.ringSeconds ?? 20)} onChange={(v) => onChange({ ...config, ringSeconds: Number(v) })}
          options={[10, 15, 20, 25, 30, 45, 60].map((s) => ({ value: String(s), label: `${s} seconds` }))} />
      </Field>
    </div>
  );
}

type Intent = { out: string; label: string };

function AiForm({ config, onChange }: FormProps) {
  const intents = (config.intents as Intent[] | undefined) ?? [];
  const setIntents = (i: Intent[]) => onChange({ ...config, intents: i });
  const freshOut = () => { for (let i = intents.length + 1; ; i++) if (!intents.some((x) => x.out === `intent_${i}`)) return `intent_${i}`; };
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
        Your AI receptionist answers here, live, with the name, greeting, voice and business details set in{" "}
        <Link href="/agents/ai/assistant" className="font-medium text-foreground underline underline-offset-2">AI Agents → Your AI Call Assistant</Link>.
        It can answer questions, take a message, book a callback and transfer to your Directory. You can give this step its own voice, facts and rules below.
      </p>
      <Field label="Extra instructions for this spot" hint="Added to your assistant's usual instructions, e.g. what the caller chose in the menu.">
        <Textarea rows={4} maxLength={4000} value={String(config.instructions ?? "")} placeholder="The caller asked for Sales. Find out what they need and offer a callback." onChange={(e) => onChange({ ...config, instructions: e.target.value })} />
      </Field>
      <Field label="Send the caller on" hint="Each one gets its own path on this block. When the caller needs one, the AI says a short line and the call continues down that path. Hand off is used when the caller needs something the AI can't do here.">
        <div className="space-y-2">
          {intents.map((x, i) => (
            <div key={x.out} className="flex items-center gap-2">
              <Input aria-label="When the caller…" placeholder="e.g. Wants a quote, Emergency, Billing question" maxLength={60} value={x.label}
                onChange={(e) => setIntents(intents.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
              <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => setIntents(intents.filter((_, j) => j !== i))}><X /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" disabled={intents.length >= 10} onClick={() => setIntents([...intents, { out: freshOut(), label: "" }])}><Plus /> Add a path</Button>
        </div>
      </Field>
      <Field label="Longest call">
        <Pick label="Longest call" value={String(config.maxMinutes ?? 5)} onChange={(v) => onChange({ ...config, maxMinutes: Number(v) })}
          options={[2, 5, 10, 15, 20, 30].map((m) => ({ value: String(m), label: `${m} minutes` }))} />
      </Field>
      <AiStepExtras config={config} onChange={onChange} />
    </div>
  );
}

type CollectField = { key: string; label: string; required: boolean };
// A readable key from a label ("Full name" -> full_name), unique in the list.
function fieldKey(label: string, taken: string[]) {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "d_$1").slice(0, 32) || "detail";
  for (let i = 1; ; i++) { const k = i === 1 ? base : `${base}_${i}`; if (!taken.includes(k)) return k; }
}

function AiCollectForm({ config, onChange, nodeId }: FormProps) {
  const fields = (config.fields as CollectField[] | undefined) ?? [];
  const setFields = (f: CollectField[]) => onChange({ ...config, fields: f });
  const rename = (i: number, label: string) => setFields(fields.map((f, j) => {
    if (j !== i) return f;
    // The key follows the label, so name a detail before using it in later blocks.
    const others = fields.filter((_, k) => k !== i).map((x) => x.key);
    return { ...f, label, key: fieldKey(label, others) };
  }));
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
        Your AI assistant asks the caller for these details, checks names and numbers back with them, and then the call goes on down
        &ldquo;Got details&rdquo;. If you connect &ldquo;Refused&rdquo;, callers who won&apos;t give them go that way.
      </p>
      <Field label="Details to collect" hint={`Later blocks can use each one, e.g. {{blocks.${nodeId ?? "this_block"}.${fields[0]?.key ?? "full_name"}}} in a Message, Split or CRM update.`}>
        <div className="space-y-2">
          {fields.map((f, i) => (
            <div key={i} className="space-y-1 rounded-lg border p-2">
              <div className="flex items-center gap-2">
                <Input aria-label="Detail" placeholder="e.g. Service address" maxLength={60} value={f.label} onChange={(e) => rename(i, e.target.value)} />
                <Button variant="ghost" size="icon-sm" aria-label="Remove" disabled={fields.length <= 1} onClick={() => setFields(fields.filter((_, j) => j !== i))}><X /></Button>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-mono">{f.key}</span>
                <label className="flex items-center gap-2">Required
                  <Switch checked={f.required} onCheckedChange={(v) => setFields(fields.map((x, j) => (j === i ? { ...x, required: v } : x)))} />
                </label>
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" disabled={fields.length >= 12}
            onClick={() => setFields([...fields, { key: fieldKey("detail", fields.map((f) => f.key)), label: "", required: true }])}><Plus /> Add a detail</Button>
        </div>
      </Field>
      <Field label="Extra instructions for this step" hint="Optional, e.g. why you need the details or how to explain it to the caller.">
        <Textarea rows={3} maxLength={2000} value={String(config.instructions ?? "")} placeholder="We need the service address to send a technician. Account numbers are 8 digits."
          onChange={(e) => onChange({ ...config, instructions: e.target.value })} />
      </Field>
      <Field label="Longest time for this step">
        <Pick label="Longest time for this step" value={String(config.maxMinutes ?? 3)} onChange={(v) => onChange({ ...config, maxMinutes: Number(v) })}
          options={[1, 2, 3, 5, 10].map((m) => ({ value: String(m), label: m === 1 ? "1 minute" : `${m} minutes` }))} />
      </Field>
      <AiStepExtras config={config} onChange={onChange} />
    </div>
  );
}

type Person = { label: string; target: Target };

function AiTransferForm({ config, onChange }: FormProps) {
  const people = (config.people as Person[] | undefined) ?? [];
  const set = (p: Person[]) => onChange({ ...config, people: p });
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
        Your AI assistant finds out who the caller needs, says a short line and puts them through. Whoever answers hears a quick summary
        (who&apos;s calling and why) before the caller joins. No answer goes down &ldquo;No answer&rdquo;; connect &ldquo;No match&rdquo; for callers nobody here can help.
      </p>
      <Field label="Who it can transfer to" hint="Describe each person the way a caller might ask for them, e.g. “Mike, sales and new quotes” or “Front desk, appointments and billing”.">
        <div className="space-y-2">
          {people.map((p, i) => (
            <div key={i} className="space-y-2 rounded-lg border p-2.5">
              <Input aria-label="Who and what they handle" placeholder="e.g. Mike, sales and new quotes" maxLength={80} value={p.label}
                onChange={(e) => set(people.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <TargetEditor target={p.target} onChange={(t) => set(people.map((x, j) => (j === i ? { ...x, target: t } : x)))}
                onRemove={people.length > 1 ? () => set(people.filter((_, j) => j !== i)) : undefined} />
            </div>
          ))}
          <Button variant="outline" size="sm" disabled={people.length >= 10} onClick={() => set([...people, { label: "", target: { owner: true } }])}><Plus /> Add a person</Button>
        </div>
      </Field>
      <Field label="Ring for">
        <Pick label="Ring for" value={String(config.ringSeconds ?? 20)} onChange={(v) => onChange({ ...config, ringSeconds: Number(v) })}
          options={[10, 15, 20, 25, 30, 45, 60].map((n) => ({ value: String(n), label: `${n} seconds` }))} />
      </Field>
      <Field label="Extra instructions for this step" hint="Optional, e.g. who handles what when it isn't obvious.">
        <Textarea rows={3} maxLength={2000} value={String(config.instructions ?? "")} placeholder="Billing questions go to the front desk. Anything about a job in progress goes to Mike."
          onChange={(e) => onChange({ ...config, instructions: e.target.value })} />
      </Field>
      <Field label="Longest time for this step">
        <Pick label="Longest time for this step" value={String(config.maxMinutes ?? 3)} onChange={(v) => onChange({ ...config, maxMinutes: Number(v) })}
          options={[1, 2, 3, 5, 10].map((m) => ({ value: String(m), label: m === 1 ? "1 minute" : `${m} minutes` }))} />
      </Field>
      <AiStepExtras config={config} onChange={onChange} />
    </div>
  );
}

function AiBookForm({ config, onChange, nodeId = "this_block" }: FormProps) {
  const daysOff = (config.daysOff as string[] | undefined) ?? [];
  const num = (k: string, d: number) => String(config[k] ?? d);
  const set = (k: string) => (v: string) => onChange({ ...config, [k]: Number(v) });
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
        Your AI assistant offers open times from your Redial calendar, inside the hours below, and books the one the caller picks. It goes on your
        calendar with their name and reason (and on Google or Outlook if you&apos;ve connected one). Connect &ldquo;No time works&rdquo; for callers who can&apos;t find a time.
      </p>
      <Field label="What callers book" hint="e.g. “a free estimate visit” or “a 30-minute consultation”.">
        <Input maxLength={80} value={String(config.what ?? "")} placeholder="an appointment" onChange={(e) => onChange({ ...config, what: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="How long">
          <Pick label="How long" value={num("minutes", 30)} onChange={set("minutes")}
            options={[15, 20, 30, 45, 60, 90, 120, 180, 240].map((m) => ({ value: String(m), label: m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours` }))} />
        </Field>
        <Field label="Earliest">
          <Pick label="Earliest" value={num("noticeHours", 2)} onChange={set("noticeHours")}
            options={[[0, "Any time today"], [1, "1 hour from now"], [2, "2 hours from now"], [4, "4 hours from now"], [24, "Tomorrow on"], [48, "2 days from now"]].map(([v, l]) => ({ value: String(v), label: String(l) }))} />
        </Field>
      </div>
      <Field label="Book up to">
        <Pick label="Book up to" value={num("daysAhead", 14)} onChange={set("daysAhead")}
          options={[3, 7, 14, 21, 30, 60].map((d) => ({ value: String(d), label: `${d} days ahead` }))} />
      </Field>
      <Field label="Hours you take bookings" hint="Times already on your Redial calendar are skipped. All-day events don't block times. Uses the call tree's time zone.">
        <WeekEditor week={(config.week as Record<string, [string, string]>) ?? {}} onChange={(w) => onChange({ ...config, week: w })} />
      </Field>
      <Field label="Days off" hint="No bookings on these dates, e.g. holidays or vacation.">
        <div className="space-y-1.5">
          {daysOff.map((d, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input type="date" value={d} aria-label="Day off" onChange={(e) => onChange({ ...config, daysOff: daysOff.map((x, k) => (k === i ? e.target.value : x)) })} className="h-8" />
              <Button variant="ghost" size="icon-sm" aria-label="Remove day off" onClick={() => onChange({ ...config, daysOff: daysOff.filter((_, k) => k !== i) })}><X /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" disabled={daysOff.length >= 60} onClick={() => onChange({ ...config, daysOff: [...daysOff, new Date().toISOString().slice(0, 10)] })}><Plus /> Add a day off</Button>
        </div>
      </Field>
      <Field label="Text a confirmation" hint="The assistant asks the caller first, and only texts if they say yes. Uses your line's number and texts.">
        <div className="space-y-2">
          <label className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm">
            <span className="flex-1">Offer a text confirmation</span>
            <Switch checked={config.textConfirm === true} onCheckedChange={(on) => onChange({ ...config, textConfirm: on })} aria-label="Offer a text confirmation" />
          </label>
          {config.textConfirm === true && (
            <Textarea rows={2} maxLength={320} value={String(config.textBody ?? "")} aria-label="Confirmation text"
              placeholder="You're booked: {what} on {when}. Reply STOP to opt out." onChange={(e) => onChange({ ...config, textBody: e.target.value })} />
          )}
          {config.textConfirm === true && <p className="text-xs text-muted-foreground">{"{what}"}, {"{when}"} and {"{name}"} are filled in. Keep &ldquo;Reply STOP to opt out.&rdquo;</p>}
        </div>
      </Field>
      <Field label="Extra instructions for this step" hint="Optional, e.g. what to ask before booking.">
        <Textarea rows={3} maxLength={2000} value={String(config.instructions ?? "")} placeholder="Ask for the service address before booking an estimate."
          onChange={(e) => onChange({ ...config, instructions: e.target.value })} />
      </Field>
      <Field label="Longest time for this step">
        <Pick label="Longest time for this step" value={num("maxMinutes", 4)} onChange={set("maxMinutes")}
          options={[2, 3, 4, 5, 10].map((m) => ({ value: String(m), label: `${m} minutes` }))} />
      </Field>
      <p className="text-xs text-muted-foreground">Later blocks can use <code>{`{{blocks.${nodeId}.when}}`}</code>, <code>caller_name</code> and <code>reason</code>, for example a Say block that confirms the time.</p>
      <AiStepExtras config={config} onChange={onChange} book />
    </div>
  );
}

// Texts the AI may send the caller during the call (ai-text.ts). The AI picks
// one by its name; it never writes or changes the words.
type AiText = { label: string; body: string };
const TEXTS_MAX = 5;
function AiTexts({ config, onChange }: FormProps) {
  const texts = (config.texts as AiText[] | undefined) ?? [];
  const put = (next: AiText[]) => onChange({ ...config, texts: next });
  const edit = (i: number, patch: Partial<AiText>) => put(texts.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  return (
    <Field label="Texts it can send" hint="Ready-made texts the assistant can send the caller while you're talking, like a sign-up link or your address. It sends one only when the caller asks or says yes, to the number they're calling from. Include Reply STOP to opt out.">
      <div className="space-y-2">
        {texts.map((t, i) => (
          <div key={i} className="space-y-2 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <Input value={t.label} maxLength={60} placeholder="Sign-up link" aria-label="What this text is" onChange={(e) => edit(i, { label: e.target.value })} />
              <Button variant="ghost" size="icon-sm" aria-label="Remove this text" onClick={() => put(texts.filter((_, j) => j !== i))}><X /></Button>
            </div>
            <Textarea rows={2} maxLength={320} value={t.body} aria-label="The text" placeholder="Sign up free at https://redial.si. Reply STOP to opt out."
              onChange={(e) => edit(i, { body: e.target.value })} />
            <p className="text-right text-xs text-muted-foreground tabular-nums">{t.body.length} / 320</p>
          </div>
        ))}
        {texts.length < TEXTS_MAX && (
          <Button variant="outline" size="sm" onClick={() => put([...texts, { label: "", body: "" }])}><Plus /> Add a text</Button>
        )}
      </div>
    </Field>
  );
}

// Every AI block: its own voice, extra guardrails and facts (on top of the
// AI Call Assistant's). A booking step can't turn on "Don't book anything".
const KNOWLEDGE_MAX = 12000;
function AiStepExtras({ config, onChange, book = false }: FormProps & { book?: boolean }) {
  const rails = (config.rails as string[] | undefined) ?? [];
  const knowledge = String(config.knowledge ?? "");
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileNote, setFileNote] = useState<string | null>(null);
  // A text, Markdown or CSV file is read here in the browser and added to the box (nothing is uploaded).
  async function addFile(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    if (file.size > 2_000_000 || !/\.(txt|md|csv)$/i.test(file.name)) { setFileNote("Use a .txt, .md or .csv file under 2 MB."); return; }
    const text = (await file.text()).replace(/\r\n/g, "\n").trim();
    const joined = [knowledge.trim(), `From ${file.name}:\n${text}`].filter(Boolean).join("\n\n");
    onChange({ ...config, knowledge: joined.slice(0, KNOWLEDGE_MAX) });
    setFileNote(joined.length > KNOWLEDGE_MAX ? `Added ${file.name}, but it was cut to fit ${KNOWLEDGE_MAX.toLocaleString()} characters.` : `Added ${file.name}.`);
  }
  const toggle = (id: string, on: boolean) => onChange({ ...config, rails: on ? [...rails, id] : rails.filter((r) => r !== id) });
  return (
    <div className="space-y-4 border-t pt-4">
      <Field label="Voice for this step" hint="Use a different voice for a department or agent, or keep your assistant's.">
        <Pick label="Voice for this step" value={String(config.voice ?? "")} onChange={(v) => onChange({ ...config, voice: v || undefined })}
          options={[{ value: "", label: "Same as my assistant" }, ...VOICES.map((v) => ({ value: v.id, label: `${v.label} · ${v.detail}` }))]} />
      </Field>
      <Field label="What this step knows" hint="Facts the assistant can use only here, e.g. prices, service area or FAQs for this department. Your business details from the AI Call Assistant are always included.">
        <div className="space-y-2">
          <Textarea rows={5} maxLength={KNOWLEDGE_MAX} value={knowledge} placeholder={"Estimates are free within 20 miles of Phoenix.\nWe service all makes of AC units."}
            onChange={(e) => onChange({ ...config, knowledge: e.target.value })} />
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload /> Add from a file</Button>
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">{knowledge.length.toLocaleString()} / {KNOWLEDGE_MAX.toLocaleString()}</span>
          </div>
          <input ref={fileRef} type="file" accept=".txt,.md,.csv,text/plain,text/markdown,text/csv" className="hidden" onChange={(e) => void addFile(e.target.files?.[0])} />
          {fileNote && <p className="text-xs text-muted-foreground">{fileNote}</p>}
        </div>
      </Field>
      <AiTexts config={config} onChange={onChange} />
      <Field label="Extra guardrails for this step" hint="Added to the rules your assistant already follows.">
        <div className="space-y-1.5">
          {GUARDRAILS.filter((g) => !(book && g.id === "no_booking")).map((g) => (
            <label key={g.id} className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm">
              <span className="flex-1">{g.label}</span>
              <Switch checked={rails.includes(g.id)} onCheckedChange={(on) => toggle(g.id, on)} aria-label={g.label} />
            </label>
          ))}
        </div>
      </Field>
    </div>
  );
}

// Outbound call trees.
export const OUTBOUND_VARS_HINT = "Use {{contact.first_name}}, {{contact.name}}, {{contact.company}}, {{campaign.assistant}}, {{campaign.business}}, {{campaign.callback_number}} and {{campaign.appointment}}.";

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <li className={cn("text-xs", ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>{ok ? "✓" : "✗"} {children}</li>;
}

function DisclosureForm({ config, onChange }: FormProps) {
  const text = String(config.text ?? "");
  return (
    <div className="space-y-3">
      <Field label="First line" hint="Who's calling, and is the person there. Wait for their answer. If there's no name on the contact, the assistant asks who it's speaking with instead.">
        <Textarea rows={2} maxLength={300} value={String(config.opening ?? "")} placeholder="Hi, this is {{campaign.assistant}} with {{campaign.business}}. Is {{contact.first_name}} available?"
          onChange={(e) => onChange({ ...config, opening: e.target.value })} />
      </Field>
      <Field label="Then, once the right person is on" hint={OUTBOUND_VARS_HINT}>
        <Textarea rows={5} maxLength={600} value={text} onChange={(e) => onChange({ ...config, text: e.target.value })} />
      </Field>
      <ul className="space-y-1" aria-label="Required parts">
        <Check ok={SAYS_AI.test(text)}>Says it&apos;s an AI assistant</Check>
        <Check ok={OFFERS_OPT_OUT.test(text)}>Tells them how to stop these calls</Check>
      </ul>
      <p className="text-xs text-muted-foreground">Every outbound call starts here, and the disclosure is said before anything else. If someone else answers, the assistant says it&apos;s an AI and asks when to call back. If they ask not to be called, the number goes on your Do not call list.</p>
    </div>
  );
}

function LeaveVoicemailForm({ config, onChange }: FormProps) {
  const text = String(config.text ?? "");
  return (
    <div className="space-y-3">
      <Field label="Message to leave" hint={OUTBOUND_VARS_HINT}>
        <Textarea rows={5} maxLength={600} value={text} onChange={(e) => onChange({ ...config, text: e.target.value })} />
      </Field>
      <ul aria-label="Required parts"><Check ok={SAYS_AI.test(text)}>Says it&apos;s from an AI assistant</Check></ul>
      <p className="text-xs text-muted-foreground">Keep it short and leave a number to call back. The call ends after the message.</p>
    </div>
  );
}

const OUTCOME_LABEL: Record<(typeof OUTCOMES)[number], string> = {
  booked: "Booked", confirmed: "Confirmed", rescheduled: "Rescheduled", canceled: "Canceled", qualified: "Qualified", not_interested: "Not interested",
  callback_requested: "Wants a call back", voicemail: "Left a voicemail", wrong_number: "Wrong number", transferred: "Transferred", completed: "Completed",
};

function OutcomeForm({ config, onChange }: FormProps) {
  return (
    <Field label="Outcome" hint="Shown on the campaign results and the contact's timeline.">
      <Pick label="Outcome" value={String(config.outcome ?? "completed")} onChange={(v) => onChange({ ...config, outcome: v })}
        options={OUTCOMES.map((o) => ({ value: o, label: OUTCOME_LABEL[o] }))} />
    </Field>
  );
}

function RetryForm({ config, onChange }: FormProps) {
  return (
    <div className="space-y-4">
      <Field label="Call again in" hint="Only inside the campaign's calling hours, and only if they can still be called.">
        <Pick label="Call again in" value={String(config.hours ?? 24)} onChange={(v) => onChange({ ...config, hours: num(v, 1, 168, 24) })}
          options={[1, 2, 4, 24, 48, 72, 168].map((h) => ({ value: String(h), label: h < 24 ? `${h} ${h === 1 ? "hour" : "hours"}` : h === 168 ? "1 week" : `${h / 24} ${h === 24 ? "day" : "days"}` }))} />
      </Field>
      <Field label="Note for next time">
        <Input maxLength={300} value={String(config.note ?? "")} placeholder="Asked to be called after lunch." onChange={(e) => onChange({ ...config, note: e.target.value })} />
      </Field>
    </div>
  );
}

function AutomationForm({ config, onChange }: FormProps) {
  const { automations } = useBuilder();
  const list = automations ?? [];
  return (
    <div className="space-y-4">
      <Field label="Automation" hint="The caller starts on it from its Added by hand trigger. Someone calling for the first time is added as a new lead.">
        {list.length ? (
          <Pick label="Automation" value={String(config.automationId ?? "")} onChange={(v) => onChange({ ...config, automationId: v })}
            options={[{ value: "", label: "Choose an automation" }, ...list.map((a) => ({ value: a.id, label: a.name }))]} />
        ) : (
          <p className="text-sm text-muted-foreground">No live automations yet. <Link href="/automations" className="underline underline-offset-2">Publish one in Automations</Link>, then pick it here.</p>
        )}
      </Field>
      <p className="text-xs text-muted-foreground">The call carries on right away: Started if the automation picked them up, Skipped if it isn&apos;t live anymore.</p>
    </div>
  );
}

export const FORMS: Partial<Record<BlockType, (p: FormProps) => React.ReactNode>> = {
  say: SayForm, gather: GatherForm, split: SplitForm, hours: HoursForm, connect: ConnectForm, voicemail: VoicemailForm, hangup: HangupForm,
  crm_update: CrmUpdateForm, message: MessageForm, directory: DirectoryForm, ai: AiForm, ai_collect: AiCollectForm, ai_transfer: AiTransferForm, ai_book: AiBookForm,
  disclosure: DisclosureForm, leave_voicemail: LeaveVoicemailForm, outcome: OutcomeForm, retry: RetryForm, automation: AutomationForm,
};
