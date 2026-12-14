"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, BatteryFull, Bot, CalendarCheck, Gavel, Headphones, Inbox, PhoneCall, PhoneForwarded, Settings, Signal, Sparkles, User, Wifi } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FEATURES } from "@/lib/redial/features";
import { cn } from "@/lib/utils";
import { seg } from "./pinned";

// The Redial app's screen as the hero's phone shows it, built from the app's
// own pieces (dark theme, Button, Badge, the live call card from
// components/redial/live-calls.tsx and the tab bar from mobile-app-section).
// Slide 1 is the live call; slide 2 is the same call in the log once Redial has
// handled it. Decorative: the section's text says the same thing.

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
export const CALLER = { number: "(480) 555-0126", place: "Scottsdale, AZ", name: "Dana", org: "Desert Sky Dental" };

const TURNS = [
  { role: "assistant", text: "Hi, you've reached Ruth's phone. This is Redial. Who's calling?", from: 0.58, to: 0.62 },
  { role: "caller", text: "Hi, it's Dana from Desert Sky Dental, confirming Ruth's cleaning on Thursday at 9:00.", from: 0.63, to: 0.69 },
  { role: "assistant", text: "Thanks, Dana. I'll let her know.", from: 0.7, to: 0.73 },
] as const;

export function AppScreen({ p, pose, shown }: { p: number; pose: string; shown: number }) {
  const named = p >= 0.66;
  const seconds = 18 + Math.round(30 * seg(p, 0.58, 0.8));
  const swipe = ease(seg(p, 0.8, 0.85)); // slide 1 out, slide 2 in
  const fade = 1 - seg(p, 0.93, 0.97); // slide 2 dissolves as we pass through
  const capA = seg(p, 0.64, 0.68) * (1 - seg(p, 0.77, 0.79));
  const capB = seg(p, 0.83, 0.86) * (1 - seg(p, 0.89, 0.91));
  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-16 z-20 px-5 text-center ch-cap">
        <div className="grid">
          <div className="col-start-1 row-start-1" style={{ opacity: capA }} aria-hidden={capA < 0.5}>
            <p className="ch-display text-2xl leading-tight font-medium sm:text-4xl">Redial tells you who it is, and why.</p>
            <p className="mt-2 hidden text-base ch-soft md:block">Listen in, take over or transfer, from the app or the web.</p>
          </div>
          <div className="col-start-1 row-start-1" style={{ opacity: capB }} aria-hidden={capB < 0.5}>
            <p className="ch-display text-2xl leading-tight font-medium sm:text-4xl">Or let her handle it.</p>
            <p className="mt-2 hidden text-base ch-soft md:block">The message is saved and the date goes on your calendar.</p>
          </div>
        </div>
      </div>

      <div aria-hidden className="pointer-events-none absolute z-20 ch-phone will-change-transform" style={{ opacity: shown, transform: pose }}>
        <Fit>
        <div className="dark relative flex h-full flex-col overflow-hidden bg-background text-foreground">
          <StatusBar />
          <div className="flex shrink-0 items-center gap-1.5 border-b px-4 py-2.5">
            <PhoneCall className="size-3.5" /><span className="text-xs font-semibold">Calls</span>
            <Badge className="ml-auto" style={{ opacity: 1 - swipe }}>Live</Badge>
          </div>

          <div className="relative flex-1 overflow-hidden">
            {/* Slide 1: the live call card, as in the app. */}
            <div className="absolute inset-0 px-3 pt-3" style={{ transform: `translateX(${-100 * swipe}%)`, opacity: 1 - swipe }}>
              <article className="space-y-3 rounded-xl border border-primary/40 bg-primary/5 p-3">
                <header className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="relative flex size-2.5">
                      <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60 motion-reduce:hidden" />
                      <span className="relative inline-flex size-2.5 rounded-full bg-primary" />
                    </span>
                    <h3 className="truncate text-sm font-semibold"><PhoneCall className="mr-1 inline size-4" />Live: {named ? `${CALLER.name}, ${CALLER.org}` : CALLER.number}</h3>
                  </div>
                  <p className="pl-4.5 text-xs text-muted-foreground"><span className="tabular-nums">0:{String(seconds).padStart(2, "0")}</span> · Redial is talking with the caller</p>
                </header>
                <div className="grid grid-cols-3 gap-1.5">
                  <Button tabIndex={-1} size="xs" variant="outline" className="min-w-0"><Headphones /> {FEATURES.insider.action}</Button>
                  <Button tabIndex={-1} size="xs" className="min-w-0"><Gavel /> {FEATURES.gavel.action}</Button>
                  <Button tabIndex={-1} size="xs" variant="outline" className="min-w-0"><PhoneForwarded /> {FEATURES.directory.action}</Button>
                </div>
                <ol className="space-y-2 text-xs">
                  {TURNS.map((t) => {
                    const k = seg(p, t.from, t.to);
                    if (!k) return null;
                    const text = t.text.slice(0, Math.round(t.text.length * k));
                    return (
                      <li key={t.text} className={cn("flex max-w-[88%] gap-2 rounded-lg px-2.5 py-2", t.role === "caller" ? "ml-auto bg-primary/10" : "bg-card")}>
                        {t.role === "assistant" ? <Bot className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /> : <User className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />}
                        <span><span className="block text-[10px] font-medium text-muted-foreground">{t.role === "assistant" ? "Redial" : "Caller"}</span>{text}</span>
                      </li>
                    );
                  })}
                </ol>
              </article>
            </div>

            {/* Slide 2: the call in the log once Redial has handled it. */}
            <div className="absolute inset-0 px-3 pt-3" style={{ transform: `translateX(${100 * (1 - swipe)}%)`, opacity: swipe * fade }}>
              <article className="space-y-3 rounded-xl border bg-card p-3">
                <header className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold">{CALLER.name}, {CALLER.org}</h3>
                    <p className="text-xs text-muted-foreground">Today, 2:14 PM · 0:48</p>
                  </div>
                  <Badge variant="secondary">Message</Badge>
                </header>
                <p className="text-xs leading-relaxed">Dana from Desert Sky Dental confirmed Ruth&apos;s cleaning for Thursday at 9:00 AM.</p>
                <div className="flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs">
                  <CalendarCheck className="size-3.5 shrink-0 text-muted-foreground" /> Cleaning, Thursday 9:00 AM · added to calendar
                </div>
              </article>
              <p className="mt-3 text-center text-[11px] text-muted-foreground">Your phone stayed quiet.</p>
            </div>
          </div>

          <TabBar />
        </div>
        </Fit>
      </div>
    </>
  );
}

// The screen is laid out once at the app's size (294 x 640 css px) and
// scaled to the phone, so it reads the same on every screen and matches the
// 3D phone's screen texture exactly.
const SCREEN = { w: 294, h: 640 };
function Fit({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setK(e.contentRect.height / SCREEN.h));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="relative h-full overflow-hidden ch-phone-screen">
      <div className="absolute top-0 left-1/2" style={{ width: SCREEN.w, height: SCREEN.h, transform: `translateX(-50%) scale(${k})`, transformOrigin: "top center" }}>
        {children}
      </div>
    </div>
  );
}

// What a phone shows at the top: the carrier (Redial, with its app icon),
// then Wi-Fi, signal and battery. The island sits in the middle.
export function StatusBar() {
  return (
    <div className="relative flex h-11 shrink-0 items-center justify-between px-5 pt-1 text-[11px] font-semibold">
      <span className="flex items-center gap-1.5">
        <span className="flex size-4 items-center justify-center rounded-sm bg-foreground text-background"><AudioLines className="size-3" /></span>
        Redial
      </span>
      <span className="absolute top-2.5 left-1/2 h-6 w-20 -translate-x-1/2 rounded-full bg-black" />
      <span className="flex items-center gap-1"><Wifi className="size-3.5" /><Signal className="size-3.5" /><BatteryFull className="size-4" /></span>
    </div>
  );
}

export function TabBar() {
  return (
    <div className="shrink-0">
      <div className="grid grid-cols-4 border-t px-2 py-2 text-[10px] text-muted-foreground">
        <span className="flex flex-col items-center gap-0.5 text-foreground"><Inbox className="size-4" />Calls</span>
        <span className="flex flex-col items-center gap-0.5"><AudioLines className="size-4" />Echo</span>
        <span className="flex flex-col items-center gap-0.5"><Sparkles className="size-4" />Ask</span>
        <span className="flex flex-col items-center gap-0.5"><Settings className="size-4" />Settings</span>
      </div>
      <div className="flex h-5 items-center justify-center"><span className="h-1 w-24 rounded-full bg-foreground/80" /></div>
    </div>
  );
}
