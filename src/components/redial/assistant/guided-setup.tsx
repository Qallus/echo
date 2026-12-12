"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Loader2, PartyPopper, Square, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AGENT_NAMES } from "@/lib/redial/agent-names";
import { MODES, VOICES, type Line } from "@/lib/redial/types";
import { cn } from "@/lib/utils";
import { useLineForm } from "../line-settings";
import { VoicePicker } from "./voice-picker";

// Guided setup for the AI Call Assistant: one question per screen, large
// text and buttons, a good answer already chosen on every screen (so Next
// always works) and a review before saving. Made to be easy for anyone.
const STEPS = ["Name", "Voice", "Greeting", "What it knows", "Who it answers", "Review"] as const;

function greetings(name: string, first: string) {
  return [
    { id: "friendly", label: "Friendly", text: `Hi, this is ${name}, ${first}'s AI assistant. ${first} can't pick up right now. May I ask who's calling and what it's about?` },
    { id: "short", label: "Short", text: `Hi, you've reached ${first}. This is ${name}, an AI assistant. Who's calling, please?` },
    { id: "business", label: "For a business", text: `Thanks for calling. This is ${name}, an AI assistant. How can I help you today?` },
  ];
}

export function GuidedSetup({ line, ownerFirst, dialpad, allSettings }: { line: Line; ownerFirst: string; dialpad: string; allSettings: string }) {
  const form = useLineForm(line);
  const { s, set } = form;
  const [step, setStep] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const name = s.assistant_name.trim() || line.assistant_name;
  const options = greetings(name, ownerFirst);
  const picked = options.find((o) => o.text === s.greeting.trim());
  const [custom, setCustom] = useState(Boolean(s.greeting.trim()) && !picked);
  const greeting = s.greeting.trim() || options[0].text;
  const modes = MODES.filter((m) => !m.needsSpamCheck || m.id === s.mode);
  const voice = VOICES.find((v) => v.id === s.voice);
  const last = step === STEPS.length - 1;
  const canNext = step !== 0 || Boolean(s.assistant_name.trim());

  if (finishing && form.msg.ok && !form.pending) {
    return (
      <div className="max-w-3xl space-y-5 rounded-3xl border bg-card p-6 sm:p-8">
        <PartyPopper className="size-10" aria-hidden />
        <h2 className="text-2xl font-semibold sm:text-3xl">{name} is ready.</h2>
        <p className="text-lg text-muted-foreground">From now on, {name} answers your Redial calls the way you set up. You can change anything here at any time.</p>
        <div className="flex flex-wrap gap-3">
          <Button size="lg" className="h-12 px-5 text-base" nativeButton={false} render={<Link href={dialpad} />}>Open Dialpad <ArrowRight /></Button>
          <Button size="lg" variant="outline" className="h-12 px-5 text-base" onClick={() => { setFinishing(false); setStep(0); }}>Go through setup again</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground">Step {step + 1} of {STEPS.length} · {STEPS[step]}</p>
        <div className="flex gap-1.5" aria-hidden>
          {STEPS.map((label, i) => <span key={label} className={cn("h-2 flex-1 rounded-full", i <= step ? "bg-foreground" : "bg-muted")} />)}
        </div>
      </div>

      <section className="space-y-5 rounded-3xl border bg-card p-5 sm:p-8">
        {step === 0 && (
          <Question title="What should your assistant be called?" help="Callers hear this name. Pick one below or type your own.">
            <Input id="gs-name" aria-label="Assistant's name" className="h-14 max-w-md text-xl md:text-xl" maxLength={40} value={s.assistant_name} onChange={(e) => set({ assistant_name: e.target.value })} />
            <div className="flex flex-wrap gap-2">
              {AGENT_NAMES.map((a) => (
                <button key={a.name} type="button" aria-pressed={s.assistant_name === a.name} onClick={() => set({ assistant_name: a.name, voice: a.voice })}
                  className={cn("h-12 rounded-full border px-5 text-base transition-colors", s.assistant_name === a.name ? "border-foreground bg-muted font-semibold" : "hover:bg-muted/50")}>
                  {a.name}
                </button>
              ))}
            </div>
          </Question>
        )}

        {step === 1 && (
          <Question title={`How should ${name} sound?`} help="Press Listen to hear each voice. Tap a voice to choose it.">
            <VoicePicker value={s.voice} onChange={(v) => set({ voice: v })} />
          </Question>
        )}

        {step === 2 && (
          <Question title="What should callers hear first?" help="Choose a greeting, then press Hear it to listen in your assistant's voice.">
            <div role="radiogroup" aria-label="Greeting" className="space-y-3">
              {options.map((o, i) => {
                const on = !custom && (picked ? picked.id === o.id : i === 0);
                return (
                  <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => { setCustom(false); set({ greeting: o.text }); }}
                    className={cn("flex w-full gap-4 rounded-2xl border p-4 text-left transition-colors", on ? "border-foreground bg-muted/50" : "hover:bg-muted/30")}>
                    <Dot on={on} />
                    <span><span className="block text-base font-semibold">{o.label}</span><span className="block text-base text-muted-foreground">&ldquo;{o.text}&rdquo;</span></span>
                  </button>
                );
              })}
              <button type="button" role="radio" aria-checked={custom} onClick={() => setCustom(true)}
                className={cn("flex w-full gap-4 rounded-2xl border p-4 text-left transition-colors", custom ? "border-foreground bg-muted/50" : "hover:bg-muted/30")}>
                <Dot on={custom} />
                <span className="text-base font-semibold">Write my own</span>
              </button>
              {custom && (
                <Textarea aria-label="Your greeting" rows={3} maxLength={500} className="text-base md:text-base" value={s.greeting} placeholder={options[0].text}
                  onChange={(e) => set({ greeting: e.target.value })} />
              )}
            </div>
            <HearIt voice={s.voice} text={greeting} />
          </Question>
        )}

        {step === 3 && (
          <Question title={`What should ${name} know?`} help={`This helps ${name} decide which calls matter. ${name} won't read it to callers. You can skip this.`}>
            <Textarea aria-label="What your assistant should know" rows={6} maxLength={4000} className="text-base md:text-base" value={s.about} onChange={(e) => set({ about: e.target.value })}
              placeholder={"For example: Always put through calls from my daughter Sarah and my doctor's office. I'm not interested in solar, insurance or car warranties."} />
          </Question>
        )}

        {step === 4 && (
          <Question title={`Which calls should ${name} answer?`} help="You can change this any time.">
            <div role="radiogroup" aria-label="Which calls to answer" className="space-y-3">
              {modes.map((m) => {
                const on = s.mode === m.id;
                return (
                  <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => set({ mode: m.id })}
                    className={cn("flex w-full gap-4 rounded-2xl border p-4 text-left transition-colors", on ? "border-foreground bg-muted/50" : "hover:bg-muted/30")}>
                    <Dot on={on} />
                    <span>
                      <span className="block text-base font-semibold">{m.label}{m.id === "unknown" && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-medium">Recommended</span>}</span>
                      <span className="block text-base text-muted-foreground">{m.detail}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Question>
        )}

        {step === 5 && (
          <Question title="Does this look right?" help="Press Change to fix anything, or Save to finish.">
            <dl className="divide-y rounded-2xl border">
              {[
                { label: "Name", value: name, at: 0 },
                { label: "Voice", value: voice ? `${voice.label} · ${voice.detail}` : s.voice, at: 1 },
                { label: "Greeting", value: `“${greeting}”`, at: 2 },
                { label: "What it knows", value: s.about.trim() || "Nothing yet", at: 3 },
                { label: "Answers", value: MODES.find((m) => m.id === s.mode)?.label ?? s.mode, at: 4 },
              ].map((r) => (
                <div key={r.label} className="flex flex-wrap items-start gap-x-4 gap-y-1 p-4">
                  <dt className="w-full shrink-0 text-base text-muted-foreground sm:w-32">{r.label}</dt>
                  <dd className="min-w-0 flex-1 text-base break-words">{r.value}</dd>
                  <Button variant="outline" onClick={() => setStep(r.at)}>Change</Button>
                </div>
              ))}
            </dl>
            {form.msg.error && <p className="text-base text-destructive">{form.msg.error}</p>}
          </Question>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        {step > 0 && <Button size="lg" variant="outline" className="h-12 px-5 text-base" onClick={() => setStep(step - 1)}><ArrowLeft /> Back</Button>}
        {last ? (
          <Button size="lg" className="h-12 px-6 text-base" disabled={form.pending} onClick={() => { setFinishing(true); form.save(); }}>
            {form.pending ? <><Loader2 className="animate-spin" /> Saving…</> : <><Check /> Save</>}
          </Button>
        ) : (
          <Button size="lg" className="h-12 px-6 text-base" disabled={!canNext} onClick={() => { if (step === 2 && !s.greeting.trim()) set({ greeting }); setStep(step + 1); }}>Next <ArrowRight /></Button>
        )}
        {step === 3 && <Button size="lg" variant="ghost" className="h-12 text-base" onClick={() => setStep(step + 1)}>Skip</Button>}
        <Link href={allSettings} className="ml-auto text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">Show all settings</Link>
      </div>
    </div>
  );
}

function Question({ title, help, children }: { title: string; help: string; children: React.ReactNode }) {
  return (
    <>
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold sm:text-3xl">{title}</h2>
        <p className="text-base text-muted-foreground sm:text-lg">{help}</p>
      </div>
      {children}
    </>
  );
}

function Dot({ on }: { on: boolean }) {
  return (
    <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border", on && "border-foreground bg-foreground text-background")}>
      {on && <Check className="size-4" aria-hidden />}
    </span>
  );
}

// Speaks the greeting in the chosen voice.
function HearIt({ voice, text }: { voice: string; text: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => audio.current?.pause(), []);

  async function hear() {
    if (state !== "idle") { audio.current?.pause(); setState("idle"); return; }
    setError(null);
    setState("loading");
    const res = await fetch("/api/redial/voice-preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voice, text }) }).catch(() => null);
    if (!res?.ok) {
      setState("idle");
      setError(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't play it right now. Try again.");
      return;
    }
    const a = new Audio(URL.createObjectURL(await res.blob()));
    audio.current = a;
    a.onended = () => setState("idle");
    a.onerror = () => setState("idle");
    a.play().then(() => setState("playing")).catch(() => setState("idle"));
  }

  return (
    <div className="space-y-2">
      <Button size="lg" variant="outline" className="h-12 px-5 text-base" onClick={hear}>
        {state === "loading" ? <><Loader2 className="animate-spin" /> Getting it ready…</> : state === "playing" ? <><Square className="fill-current" /> Stop</> : <><Volume2 /> Hear it</>}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
