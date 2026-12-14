"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight, Check, Eye, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { saveAssistant } from "@/lib/redial/actions";
import { defaultGreeting } from "@/lib/redial/assistant";
import { ASSISTANT_SECTIONS, GUARDRAILS, LANGUAGES, PACES, defaultTextBack, sectionDone, settingsFromLine, textBackBody, type AssistantSettings } from "@/lib/redial/assistant-options";
import { segmentsOf } from "@/lib/sms/pricing";
import { VOICES, type Line } from "@/lib/redial/types";
import { cn } from "@/lib/utils";
import { VoicePicker } from "./voice-picker";

// The AI Call Assistant's settings, one tab at a time: Configuration (who it
// is, what it says and the rules it follows) and Speech (how it sounds).
// Plain words and roomy controls: anyone should be able to set this up.
export function AssistantForm({ line, ownerFirst, textFrom, section, protection }: { line: Line; ownerFirst: string; textFrom: string; section: "configuration" | "speech"; protection: boolean }) {
  const [s, setS] = useState(() => settingsFromLine(line));
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState(false);
  // The preview button sits in the page header, next to Try it live.
  const actions = useSyncExternalStore(noSubscribe, () => document.getElementById("assistant-actions"), () => null);
  const set = (patch: Partial<AssistantSettings>) => { setS((x) => ({ ...x, ...patch })); setMsg({}); };
  const save = () => start(async () => setMsg(await saveAssistant(line.id, s)));
  const name = s.assistant_name.trim() || line.assistant_name;
  const greeting = s.greeting.trim() || defaultGreeting({ assistant_name: name }, ownerFirst);
  const voice = VOICES.find((v) => v.id === s.voice);
  const paceAt = Math.max(0, PACES.findIndex((p) => p.id === s.speech_pace));
  const pace = PACES[paceAt];
  const textBack = textBackBody(s.text_back_message, textFrom);
  const sections = ASSISTANT_SECTIONS[section];
  const [at, setAt] = useState(0);
  const next = sections[at + 1];
  const toggleRail = (id: string) => set({ guardrails: s.guardrails.includes(id) ? s.guardrails.filter((g) => g !== id) : [...s.guardrails, id] });
  const bodies: Record<string, React.ReactNode> = {
    who: (
          <>
            <Field id="as-name" label="Assistant's name" help="Callers hear this name. Pick anything you like.">
              <Input id="as-name" className="h-11 max-w-md text-base md:text-base" maxLength={40} value={s.assistant_name} onChange={(e) => set({ assistant_name: e.target.value })} />
            </Field>

            <Field id="as-about" label="Instructions" help={`What ${name} should know about you and your calls. Used to decide what's important; ${name} won't share it with callers.`}>
              <Textarea id="as-about" rows={6} maxLength={4000} className="text-base md:text-base" value={s.about} onChange={(e) => set({ about: e.target.value })}
                placeholder={"e.g. I run a roofing company. Always put through calls about active jobs or storm damage. I'm not interested in solar, insurance or marketing offers. My wife is Sarah."} />
            </Field>

            <section className="space-y-3">
              <Heading title="Model" help={`The AI that powers ${name}.`} />
              <p className="w-fit rounded-xl border bg-muted/30 px-4 py-2.5 text-sm">Grok Voice (latest) · the newest xAI voice model</p>
            </section>
          </>
    ),
    greeting: (
          <>
            <section className="space-y-3">
              <Field id="as-greeting" label="Welcome message" help={`The first thing callers hear. Leave it blank to use the one shown. ${name} always says it's an AI if asked.`}>
                <Textarea id="as-greeting" rows={3} maxLength={500} className="text-base md:text-base" value={s.greeting}
                  placeholder={defaultGreeting({ assistant_name: name }, ownerFirst)} onChange={(e) => set({ greeting: e.target.value })} />
              </Field>
              <Toggle label="Caller can interrupt" help="When on, a caller who starts talking stops the welcome message. When off, callers hear all of it first."
                checked={s.interrupt_greeting} onChange={(v) => set({ interrupt_greeting: v })} />
            </section>
          </>
    ),
    rules: (
          <>
            <section className="space-y-3">
              <Heading title="Guardrails" help={`Rules ${name} always follows. Tap to turn one on or off. ${name} already sends emergencies to 911 and never shares your private details.`} />
              <div className="flex flex-wrap gap-2">
                {GUARDRAILS.map((g) => {
                  const on = s.guardrails.includes(g.id);
                  return (
                    <button key={g.id} type="button" aria-pressed={on} onClick={() => toggleRail(g.id)}
                      className={cn("flex h-11 items-center gap-2 rounded-full border px-4 text-sm transition-colors", on ? "border-foreground bg-foreground text-background" : "hover:bg-muted/50")}>
                      {on ? <Check className="size-4" /> : <Plus className="size-4" />} {g.label}
                    </button>
                  );
                })}
              </div>
              <Label htmlFor="as-rules" className="pt-2 text-sm font-medium">Your own rules <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Textarea id="as-rules" rows={3} maxLength={2000} className="text-base md:text-base" value={s.own_rules} onChange={(e) => set({ own_rules: e.target.value })}
                placeholder="e.g. Never tell callers my office address. Always ask for a callback time." />
            </section>

            <Toggle label="Know caller's phone number" help={`When on, ${name} sees the caller ID and can check it's the best number to call back.`}
              checked={s.know_caller_number} onChange={(v) => set({ know_caller_number: v })} />

            <Field id="as-max" label="Longest call" help={`${name} wraps up politely when the time is almost up.`}>
              <Pick id="as-max" label="Longest call" className="max-w-xs" value={String(s.max_seconds)} onChange={(v) => set({ max_seconds: Number(v) })}
                options={[60, 90, 120, 180, 240, 300].map((n) => ({ value: String(n), label: n < 120 ? `${n} seconds` : `${n / 60} minutes` }))} />
            </Field>

            <section className="space-y-3">
              <Heading title="Tools" help={`What ${name} can do during a call.`} />
              <ul className="divide-y rounded-2xl border">
                <ToolRow title="Take messages" detail="Saves who called, why, and the best number, and sends you the summary." on />
                <ToolRow title="Put important calls through" detail="Rings your phone for family or urgent calls." on={line.allow_connect && Boolean(line.forward_to)}
                  manage={<Link href={`/calls?line=${line.id}&tab=rules`} className="underline underline-offset-4">Change in Rules</Link>} />
                <ToolRow title="Scam checks" detail="Asks for your family code word and can call family back to check a story." on={protection}
                  manage={<Link href={`/calls?line=${line.id}&tab=protection`} className="underline underline-offset-4">Change in Protection</Link>} />
                <ToolRow title="Hang up" detail="Ends the call politely when it's done." on />
              </ul>
            </section>

            <section className="space-y-3">
              <Heading title="Connectors and files" help={`Coming soon: let ${name} check your calendar and contacts, and answer from your own documents.`} />
            </section>
          </>
    ),
    missed: (
          <>
            <section className="space-y-3">
              <Heading title="When you miss a call" help="If nobody answers, or the caller leaves a voicemail, Redial can text them right away from this number so you don't lose them." />
              <Toggle label="Text back missed calls" help="One text per caller per day. Never to blocked numbers, scam calls, landlines, or anyone who replied STOP."
                checked={s.text_back} onChange={(v) => set({ text_back: v })} />
              {s.text_back && (
                <div className="space-y-3 rounded-2xl border p-4">
                  <Label htmlFor="as-textback" className="text-base font-semibold">Your text</Label>
                  <Textarea id="as-textback" rows={3} maxLength={320} className="text-base md:text-base" value={s.text_back_message}
                    placeholder={defaultTextBack(textFrom)} onChange={(e) => set({ text_back_message: e.target.value })} />
                  <p className="text-sm text-muted-foreground">Leave it blank to use the one shown. If they reply CALL, you get a call back reminder. Replies show up in Texts.</p>
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-muted-foreground">What they get</p>
                    <div className="w-fit max-w-md rounded-2xl rounded-bl-sm bg-muted px-4 py-3 text-base">{textBack}</div>
                    <p className="text-xs text-muted-foreground">{segmentsOf(textBack) === 1 ? "Uses 1 text" : `Uses ${segmentsOf(textBack)} texts`} from your monthly texts each time.</p>
                  </div>
                </div>
              )}
            </section>
          </>
    ),
    voice: (
          <>
            <section className="space-y-3">
              <Heading title="Voice" help="Press play to hear each voice, then pick the one you like. Eve and Leo have British accents." />
              <VoicePicker value={s.voice} onChange={(v) => set({ voice: v })} />
            </section>
          </>
    ),
    pacing: (
          <>
            <section className="space-y-3">
              <Heading title="Speaking speed" help={`How quickly ${name} talks.`} />
              <div className="max-w-md space-y-2 rounded-xl border bg-card p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-semibold">{pace.label}</span>
                  <span className="text-xs text-muted-foreground">{pace.detail}</span>
                </div>
                <Slider aria-label="Speaking speed" min={0} max={PACES.length - 1} step={1} value={paceAt} onValueChange={(i) => set({ speech_pace: PACES[i].id })} />
                <div className="flex justify-between text-xs text-muted-foreground">
                  {PACES.map((p) => (
                    <button key={p.id} type="button" onClick={() => set({ speech_pace: p.id })} className={cn("hover:text-foreground", p.id === pace.id && "font-medium text-foreground")}>{p.label}</button>
                  ))}
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <Toggle label="Follow up after silence" help={`When on, ${name} checks in if the caller goes quiet, and politely ends the call if no one answers.`}
                checked={s.silence_followup} onChange={(v) => set({ silence_followup: v })} />
              {s.silence_followup && (
                <div className="space-y-4 rounded-2xl border p-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="as-checkin" className="text-sm font-semibold">What {name} says to check in</Label>
                    <Input id="as-checkin" className="h-11 text-base md:text-base" maxLength={200} value={s.silence_checkin}
                      placeholder="e.g. Are you still there? Take your time." onChange={(e) => set({ silence_checkin: e.target.value })} />
                    <p className="text-xs text-muted-foreground">Said after about 8 seconds of quiet, up to twice.</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="as-goodbye" className="text-sm font-semibold">What {name} says before hanging up</Label>
                    <Input id="as-goodbye" className="h-11 text-base md:text-base" maxLength={200} value={s.silence_goodbye}
                      placeholder={`e.g. It sounds like we got cut off. I'll let ${ownerFirst || "them"} know you called. Goodbye!`} onChange={(e) => set({ silence_goodbye: e.target.value })} />
                    <p className="text-xs text-muted-foreground">Leave either one blank and {name} uses its own short words.</p>
                  </div>
                </div>
              )}
            </section>
          </>
    ),
    words: (
          <>
            <Field id="as-keyterms" label="Keyterms" help={`Names and words callers often say, so ${name} hears and spells them right. Separate them with commas.`}>
              <Textarea id="as-keyterms" rows={2} maxLength={1000} className="text-base md:text-base" value={s.keyterms} onChange={(e) => set({ keyterms: e.target.value })}
                placeholder="e.g. Qallus, Dr. Nguyen, Scottsdale, Sarah" />
            </Field>

            <Field id="as-lang" label="Language" help={`The language ${name} speaks. Automatic answers in whatever language the caller uses.`}>
              <Pick id="as-lang" label="Language" className="max-w-sm" value={s.language} onChange={(v) => set({ language: v })}
                options={LANGUAGES.map((l) => ({ value: l.id, label: l.label }))} />
            </Field>

            <section className="space-y-3">
              <Heading title="Pronunciation" help={`Tell ${name} how to say names or words it might get wrong.`} />
              {s.pronunciations.map((p, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <Input aria-label="Word" placeholder="Word, e.g. Qallus" className="h-11 w-48 text-base md:text-base" maxLength={60} value={p.word}
                    onChange={(e) => set({ pronunciations: s.pronunciations.map((x, j) => (j === i ? { ...x, word: e.target.value } : x)) })} />
                  <span className="text-sm text-muted-foreground">say it like</span>
                  <Input aria-label="Say it like" placeholder="e.g. KAL-us" className="h-11 w-48 text-base md:text-base" maxLength={80} value={p.say}
                    onChange={(e) => set({ pronunciations: s.pronunciations.map((x, j) => (j === i ? { ...x, say: e.target.value } : x)) })} />
                  <Button variant="ghost" size="icon" aria-label="Remove" onClick={() => set({ pronunciations: s.pronunciations.filter((_, j) => j !== i) })}><X /></Button>
                </div>
              ))}
              {s.pronunciations.length < 30 && (
                <Button variant="outline" onClick={() => set({ pronunciations: [...s.pronunciations, { word: "", say: "" }] })}><Plus /> Add a word</Button>
              )}
            </section>
          </>
    ),
  };
  const body = bodies[sections[at].id];

  return (
    <div className="max-w-3xl">
      <div className="space-y-10">
        <SectionTabs label={section === "configuration" ? "Configuration sections" : "Speech sections"} at={at} onPick={setAt}
          sections={sections.map((x) => ({ label: x.label, done: sectionDone(x.id, s) }))} />
        {actions && createPortal(<Button variant="outline" size="sm" onClick={() => setPreview(true)}><Eye /> See what callers hear</Button>, actions)}
        {body}
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" className="h-11 px-6 text-base" onClick={save} disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
          {next && <Button size="lg" variant="outline" className="h-11 px-5 text-base" onClick={() => setAt(at + 1)}>Next: {next.label} <ArrowRight /></Button>}
          {(msg.ok || msg.error) && <p className={msg.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.error ?? msg.ok}</p>}
        </div>
      </div>

      <ResponsivePanel id="assistant-preview" open={preview} onOpenChange={setPreview} title="What callers hear" description={`How ${name} answers, with your current settings (saved or not).`}>
        <div className="space-y-4">
          <div className="rounded-2xl rounded-tl-sm bg-muted px-4 py-3 text-base">{greeting}</div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Name</dt><dd>{name}</dd>
            <dt className="text-muted-foreground">Voice</dt><dd>{voice ? `${voice.label} · ${voice.detail}` : s.voice}</dd>
            <dt className="text-muted-foreground">Speed</dt><dd>{pace.label}</dd>
            <dt className="text-muted-foreground">Language</dt><dd>{LANGUAGES.find((l) => l.id === s.language)?.label ?? "Automatic"}</dd>
            <dt className="text-muted-foreground">Guardrails</dt><dd>{s.guardrails.length ? `${s.guardrails.length} on` : "Standard only"}</dd>
            <dt className="text-muted-foreground">Silence</dt><dd>{s.silence_followup ? "Checks in, then ends the call" : "Waits quietly"}</dd>
          </dl>
          {s.silence_followup && (s.silence_checkin.trim() || s.silence_goodbye.trim()) && (
            <div className="space-y-2">
              {s.silence_checkin.trim() && <div className="w-fit max-w-full rounded-2xl rounded-tl-sm bg-muted px-4 py-3 text-sm">{s.silence_checkin.trim()}</div>}
              {s.silence_goodbye.trim() && <div className="w-fit max-w-full rounded-2xl rounded-tl-sm bg-muted px-4 py-3 text-sm">{s.silence_goodbye.trim()}</div>}
            </div>
          )}
        </div>
      </ResponsivePanel>
    </div>
  );
}

function Heading({ title, help }: { title: string; help: string }) {
  return (
    <div className="space-y-1">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{help}</p>
    </div>
  );
}

function Field({ id, label, help, children }: { id: string; label: string; help: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <Label htmlFor={id} className="text-base font-semibold">{label}</Label>
      {children}
      <p className="text-sm text-muted-foreground">{help}</p>
    </section>
  );
}

function Toggle({ label, help, checked, onChange }: { label: string; help: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4">
      <span><span className="block text-base font-semibold">{label}</span><span className="block text-sm text-muted-foreground">{help}</span></span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

function ToolRow({ title, detail, on, manage }: { title: string; detail: string; on: boolean; manage?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4">
      <span className="min-w-0 flex-1"><span className="block text-base font-medium">{title}</span><span className="block text-sm text-muted-foreground">{detail}</span></span>
      <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", on ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground")}>{on ? "On" : "Off"}</span>
      {manage && <span className="w-full text-sm text-muted-foreground sm:w-auto">{manage}</span>}
    </li>
  );
}

const noSubscribe = () => () => {};

// Recording Studio style section tabs: a number turns into a check once the
// section is filled in; any tab can be opened again to edit it.
function SectionTabs({ label, sections, at, onPick }: { label: string; sections: { label: string; done: boolean }[]; at: number; onPick: (i: number) => void }) {
  return (
    <div role="tablist" aria-label={label} className="flex w-full gap-1 overflow-x-auto rounded-lg border bg-muted/40 p-1 [scrollbar-width:none] sm:w-fit">
      {sections.map((x, i) => (
        <button key={x.label} type="button" role="tab" aria-selected={at === i} onClick={() => onPick(i)}
          className={cn("flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap", at === i ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          <span className={cn("flex size-5 items-center justify-center rounded-full text-[11px]", x.done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
            {x.done ? <Check className="size-3" aria-label="Done" /> : i + 1}
          </span>
          {x.label}
        </button>
      ))}
    </div>
  );
}
