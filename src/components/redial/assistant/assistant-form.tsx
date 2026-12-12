"use client";

import { Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { Textarea } from "@/components/ui/textarea";
import { defaultGreeting } from "@/lib/redial/assistant";
import { VOICES, type Line } from "@/lib/redial/types";
import { cn } from "@/lib/utils";
import { SaveBar, useLineForm } from "../line-settings";

// The AI Call Assistant's settings, one tab at a time: Configuration (who it
// is and what it says) and Speech (how it sounds). Plain words and roomy
// controls: this has to be easy for anyone to set up.
export function AssistantForm({ line, ownerFirst, section }: { line: Line; ownerFirst: string; section: "configuration" | "speech" }) {
  const form = useLineForm(line);
  const { s, set } = form;
  const name = s.assistant_name.trim() || line.assistant_name;
  const greeting = s.greeting.trim() || defaultGreeting({ assistant_name: name }, ownerFirst);
  const voice = VOICES.find((v) => v.id === s.voice);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-8">
        {section === "configuration" ? (
          <>
            <Field id="as-name" label="Assistant's name" help="Callers hear this name. Pick anything you like.">
              <Input id="as-name" className="h-11 max-w-md text-base" maxLength={40} value={s.assistant_name} onChange={(e) => set({ assistant_name: e.target.value })} />
            </Field>
            <Field id="as-greeting" label="Welcome message" help="The first thing callers hear. Leave it blank to use the one shown. Your assistant always says it's an AI if asked.">
              <Textarea id="as-greeting" rows={3} maxLength={500} className="text-base" value={s.greeting}
                placeholder={defaultGreeting({ assistant_name: name }, ownerFirst)} onChange={(e) => set({ greeting: e.target.value })} />
            </Field>
            <Field id="as-about" label="What your assistant should know" help="Used only to decide what's important. Your assistant won't share it with callers.">
              <Textarea id="as-about" rows={6} maxLength={4000} className="text-base" value={s.about} onChange={(e) => set({ about: e.target.value })}
                placeholder={"e.g. I run a roofing company. Always put through calls about active jobs or storm damage. I'm not interested in solar, insurance or marketing offers. My wife is Sarah."} />
            </Field>
            <Field id="as-max" label="Longest call" help="Your assistant wraps up politely when the time is almost up.">
              <Pick id="as-max" label="Longest call" className="max-w-xs" value={String(s.max_seconds)} onChange={(v) => set({ max_seconds: Number(v) })}
                options={[60, 90, 120, 180, 240, 300].map((n) => ({ value: String(n), label: n < 120 ? `${n} seconds` : `${n / 60} minutes` }))} />
            </Field>
          </>
        ) : (
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-semibold">Voice</h2>
              <p className="text-sm text-muted-foreground">Choose how your assistant sounds on the phone.</p>
            </div>
            <div role="radiogroup" aria-label="Voice" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {VOICES.map((v) => {
                const on = s.voice === v.id;
                return (
                  <button key={v.id} type="button" role="radio" aria-checked={on} onClick={() => set({ voice: v.id })}
                    className={cn("flex min-h-20 items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors", on ? "border-foreground bg-muted/50" : "hover:bg-muted/40")}>
                    <span>
                      <span className="block text-base font-semibold">{v.label}</span>
                      <span className="block text-sm text-muted-foreground">{v.detail}</span>
                    </span>
                    {on && <Check className="size-5 shrink-0" aria-hidden />}
                  </button>
                );
              })}
            </div>
          </section>
        )}
        <SaveBar form={form} />
      </div>

      <aside className="h-fit space-y-3 rounded-2xl border bg-card p-5 lg:sticky lg:top-4">
        <h2 className="text-sm font-medium text-muted-foreground">What callers hear</h2>
        <div className="rounded-2xl rounded-tl-sm bg-muted px-4 py-3 text-base">{greeting}</div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Name</dt><dd>{name}</dd>
          <dt className="text-muted-foreground">Voice</dt><dd>{voice ? `${voice.label} · ${voice.detail}` : s.voice}</dd>
        </dl>
      </aside>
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
