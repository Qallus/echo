import { AudioLines, Check, CircleCheck, FileText, Play, Send, type LucideIcon } from "lucide-react";
import { Named } from "@/components/marketing/agent-name";
import { cn } from "@/lib/utils";
import { Bubble } from "./redial-scenes";
import { Caret, In, Waveform, clock, typed } from "./scenes";

// The pieces the landing page demos are drawn with (feature-, industry- and
// compare-scenes.tsx). Same rules as scenes.tsx: everything is drawn from `t`,
// and data-cursor marks what the cursor clicks. "{agent}" becomes the
// assistant's name.

export type SceneProps = { t: number };
export type Line = { at: number; who: "ai" | "caller" | "you"; name?: string; text: string };

export function Screen({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div data-scene className="flex h-full flex-col bg-gradient-to-b from-muted/70 to-background px-5 pt-16 pb-12">
      <p className="text-xl font-semibold"><Named text={title} /></p>
      {sub && <p className="text-[13px] text-muted-foreground"><Named text={sub} /></p>}
      <div className="mt-5 flex min-h-0 flex-1 flex-col gap-3">{children}</div>
    </div>
  );
}

// A dark opening screen (the problem), then a sheet slides up (the fix).
export function Opening({ t, tint, kicker, title, children, fixAt = 3200, fix, fixSub }: {
  t: number; tint: string; kicker: string; title: string; children: React.ReactNode; fixAt?: number; fix: string; fixSub: string;
}) {
  return (
    <div data-scene className="relative h-full overflow-hidden px-6 pt-20 text-white" style={{ background: `radial-gradient(130% 75% at 50% 0%, ${tint} 0%, #18181b 58%, #09090b 100%)` }}>
      <p className="text-xs font-medium tracking-widest text-white/65 uppercase">{kicker}</p>
      <p className="mt-1 text-[28px] leading-tight font-semibold text-balance">{title}</p>
      <div className="mt-6 space-y-2.5">{children}</div>
      <div className={cn("absolute inset-x-0 bottom-0 rounded-t-[2rem] bg-background px-6 pt-6 pb-14 text-foreground transition-transform duration-700 ease-out", t > fixAt ? "translate-y-0" : "translate-y-full")}>
        <div className="flex items-center gap-3">
          <span className="relative flex size-12 shrink-0 items-center justify-center rounded-full bg-foreground text-background"><span className="absolute inset-0 animate-ping rounded-full bg-foreground/30" /><AudioLines className="relative size-5" /></span>
          <div><p className="text-lg leading-tight font-semibold"><Named text={fix} /></p><p className="mt-0.5 text-sm text-muted-foreground"><Named text={fixSub} /></p></div>
        </div>
      </div>
    </div>
  );
}

export function DarkRow({ show, icon: Icon, title, sub, right }: { show: boolean; icon: LucideIcon; title: string; sub: string; right?: React.ReactNode }) {
  return (
    <In show={show} className="flex items-center gap-3 rounded-2xl bg-white/10 p-3 ring-1 ring-white/10">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/15"><Icon className="size-5" /></span>
      <span className="min-w-0 flex-1 leading-tight"><span className="block font-medium">{title}</span><span className="text-xs text-white/65">{sub}</span></span>
      {right && <span className="text-xs text-white/75">{right}</span>}
    </In>
  );
}

// A ringing call on a dark screen.
export function DarkCall({ show, icon: Icon, color, over, title, sub }: { show: boolean; icon: LucideIcon; color: string; over: string; title: string; sub: string }) {
  return (
    <In show={show} className="flex items-center gap-3 rounded-2xl bg-white p-4 text-neutral-900 shadow-2xl">
      <span className={cn("flex size-12 shrink-0 animate-bounce items-center justify-center rounded-full text-white", color)}><Icon className="size-5" /></span>
      <span className="leading-tight"><span className="block text-xs text-neutral-500">{over}</span><span className="block text-lg font-semibold">{title}</span><span className="text-xs text-neutral-500">{sub}</span></span>
    </In>
  );
}

export function Chat({ t, lines }: { t: number; lines: Line[] }) {
  return <div className="space-y-2.5">{lines.map((l) => <In key={l.at} show={t > l.at}><Bubble who={l.who} name={l.name}><Named text={l.text} /></Bubble></In>)}</div>;
}

export function Panel({ show = true, icon: Icon, title, className, children }: { show?: boolean; icon?: LucideIcon; title?: string; className?: string; children: React.ReactNode }) {
  return (
    <In show={show} className={cn("rounded-2xl border bg-background p-4 shadow-lg", className)}>
      {title && <p className="mb-2.5 flex items-center gap-2 text-sm font-semibold">{Icon && <Icon className="size-4" />}<span><Named text={title} /></span></p>}
      {children}
    </In>
  );
}

const TONES = {
  good: "bg-emerald-700 text-white", bad: "bg-red-600 text-white", dark: "bg-foreground text-background", plain: "border bg-background",
};
export function Note({ show, tone = "good", icon: Icon = CircleCheck, className, children }: { show: boolean; tone?: keyof typeof TONES; icon?: LucideIcon; className?: string; children: string }) {
  return <In show={show} className={cn("flex items-center gap-2 rounded-xl px-3 py-2.5 text-[13px] font-medium", TONES[tone], className)}><Icon className="size-4 shrink-0" /><span><Named text={children} /></span></In>;
}

// A form that fills itself in.
export function Fields({ t, title, icon, fields, className }: { t: number; title: string; icon?: LucideIcon; fields: { label: string; value: string; at: number }[]; className?: string }) {
  return (
    <Panel icon={icon ?? FileText} title={title} className={className}>
      <dl className="space-y-2.5 text-sm">
        {fields.map((f) => (
          <div key={f.label} className="flex items-center justify-between gap-3 border-b border-dashed pb-2 last:border-0 last:pb-0">
            <dt className="shrink-0 text-muted-foreground">{f.label}</dt>
            <dd className="flex min-h-5 items-center gap-1.5 text-right font-medium">{typed(f.value, t, f.at, 30)}<Caret on={t > f.at && t < f.at + 500} />{t > f.at + 700 && <Check className="size-3.5 shrink-0 text-emerald-600" />}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

// Choices, one of them picked.
export function Choices({ items, picked, cursor }: { items: { icon: LucideIcon; title: string; sub: string }[]; picked?: string; cursor?: string }) {
  return (
    <div className="space-y-2">
      {items.map(({ icon: Icon, title, sub }) => {
        const on = picked === title;
        return (
          <div key={title} data-cursor={cursor === title ? "choice" : undefined} className={cn("flex items-center gap-3 rounded-xl border bg-background p-3 transition-all duration-500", on ? "border-emerald-600 shadow-md" : picked && "opacity-45")}>
            <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors", on ? "bg-emerald-700 text-white" : "bg-muted")}><Icon className="size-4" /></span>
            <span className="min-w-0 flex-1 leading-tight"><span className="block text-sm font-medium"><Named text={title} /></span><span className="text-xs text-muted-foreground"><Named text={sub} /></span></span>
            {on && <Check className="size-4 text-emerald-600" />}
          </div>
        );
      })}
    </div>
  );
}

// What the person who answers hears first, and their "press 1".
export function Whisper({ show, done, who, text }: { show: boolean; done: boolean; who: string; text: string }) {
  return (
    <In show={show} className="rounded-2xl border bg-background p-4 shadow-lg">
      <p className="text-sm font-semibold">Ringing {who}</p>
      <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-[13px]">&ldquo;{text}&rdquo;</p>
      <div className="mt-3 flex items-center gap-3">
        <span data-cursor="press1" className={cn("flex size-12 items-center justify-center rounded-full text-xl font-semibold transition-colors", done ? "bg-emerald-700 text-white" : "bg-muted")}>1</span>
        <span className="text-[13px] text-muted-foreground">{done ? "Connected" : "Press 1 to take the call"}</span>
      </div>
    </In>
  );
}

export function Player({ t, from = 0, start = 0 }: { t: number; from?: number; start?: number }) {
  const playing = t > from;
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-foreground p-4 text-background">
      <span data-cursor="play" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-background text-foreground"><Play className="size-5 fill-current" /></span>
      <Waveform bars={24} live={playing} className={playing ? "[&>span]:bg-background/70" : "[&>span]:bg-background/40"} />
      <span className="text-xs tabular-nums">{clock(start + Math.max(0, t - from) / 1000)}</span>
    </div>
  );
}

// A checklist that fills in.
export function Checks({ t, at, step = 500, items, icon: Icon = Check, warn }: { t: number; at: number; step?: number; items: string[]; icon?: LucideIcon; warn?: boolean }) {
  return <div className="space-y-2.5 text-[13px]">{items.map((x, i) => <In key={x} show={t > at + i * step} className="flex items-start gap-2"><Icon className={cn("mt-0.5 size-4 shrink-0", warn ? "text-red-600" : "text-emerald-600")} /><span><Named text={x} /></span></In>)}</div>;
}

// A text thread: the draft types itself, the cursor sends it, replies arrive.
export function Thread({ t, name, sub, draft, sentAt, after = [], before = [], color = "bg-sky-700" }: {
  t: number; name: string; sub: string; draft: string; sentAt: number; after?: { at: number; me?: boolean; text: string }[]; before?: { text: string; me?: boolean }[]; color?: string;
}) {
  const sent = t > sentAt;
  const msg = (me: boolean | undefined) => cn("w-fit max-w-[82%] rounded-2xl px-3.5 py-2.5", me ? cn("ml-auto rounded-br-sm text-white", color) : "rounded-bl-sm bg-muted");
  return (
    <div data-scene className="flex h-full flex-col bg-gradient-to-b from-muted/70 to-background pt-14 pb-12">
      <div className="border-b pb-3 text-center">
        <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background">{name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
        <p className="mt-1 text-sm font-semibold">{name}</p>
        <p className="text-[11px] text-muted-foreground">{sub}</p>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pt-5 text-sm">
        {before.map((m) => <p key={m.text} className={msg(m.me)}>{m.text}</p>)}
        <In show={sent} className={msg(true)}>{draft}</In>
        <In show={t > sentAt + 400} className="-mt-1.5 text-right text-[11px] text-muted-foreground">Delivered</In>
        {after.map((m) => <In key={m.text} show={t > m.at} className={msg(m.me)}>{m.text}</In>)}
      </div>
      <div className="flex items-end gap-2 px-4">
        <p className="min-h-20 flex-1 rounded-2xl border bg-background px-3.5 py-2.5 text-sm">{sent ? <span className="text-muted-foreground">Text message</span> : <>{typed(draft, t, 300, 38)}<Caret on={t > 300} /></>}</p>
        <span data-cursor="send-text" className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-white transition-colors", sent ? "bg-emerald-700" : color)}>{sent ? <Check className="size-5" /> : <Send className="size-5" />}</span>
      </div>
    </div>
  );
}

// Cursor moves to `target`, then clicks it at `at`.
export const clickAt = (target: string, at: number) => [{ at: Math.max(0, at - 700), target }, { at: at - 100, target, click: true }];
