"use client";

import { useState } from "react";
import { BadgeCheck, Loader2, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { DEMO_CONSENT } from "@/lib/demo-call";
import { cn } from "@/lib/utils";

// The demo call form, drawn as a Redial screen inside a phone. Step one:
// name, email and US mobile, the consent box, then the texted code. The
// verified id is kept for this browser session so Section 8 can find the call.

type Step = "form" | "code" | "done";
export const DEMO_KEY = "redial-demo-call";

async function post(body: Record<string, unknown>) {
  const res = await fetch("/api/demo-call", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({ error: "Something went wrong. Try again." }))) as { id?: string; ok?: boolean; error?: string };
}

// `frame`: how much of the phone itself shows (0 to 1); `content`: the screen's
// contents. The homepage fades the phone in around the call cards first, then
// the form in once the cards have gone. `screenRef` measures the glass.
export function DemoPhone({ active, className, style, frame = 1, content = 1, screenRef }: {
  active: boolean; className?: string; style?: React.CSSProperties; frame?: number; content?: number; screenRef?: React.Ref<HTMLDivElement>;
}) {
  const [step, setStep] = useState<Step>("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [id, setId] = useState("");
  const [f, setF] = useState({ firstName: "", lastName: "", email: "", phone: "", company: "", consent: false });
  const [code, setCode] = useState("");
  const tab = active ? 0 : -1;
  // Point people at the form: a callout slides out beside the phone and the
  // first field pulses in the highlighter green until they start typing.
  const nudge = active && step === "form" && !f.firstName;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function start(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true); setError("");
    const r = await post({ action: "start", ...f });
    setBusy(false);
    if (r.error || !r.id) return setError(r.error ?? "Couldn't send the code.");
    setId(r.id); setCode(""); setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await post({ action: "verify", id, code });
    setBusy(false);
    if (!r.ok) return setError(r.error ?? "Couldn't check the code.");
    try { sessionStorage.setItem(DEMO_KEY, id); } catch {}
    setStep("done");
  }

  return (
    <div className={cn("dark absolute aspect-[9/19.5] h-[min(36rem,72svh)] text-foreground", className)} style={style} aria-hidden={!active} inert={!active}>
      {/* The body: a brushed titanium rim, side buttons, a black bezel. */}
      <div className="absolute inset-0 rounded-[3rem] p-[3px]" style={{ opacity: frame,
        background: "linear-gradient(150deg, #9a9da3 0%, #45474c 18%, #1c1d20 45%, #2c2d31 70%, #7c7f85 100%)",
        boxShadow: "0 40px 80px -20px rgb(0 0 0 / 0.75), 0 18px 30px -12px rgb(0 0 0 / 0.6), inset 0 0 0 1px rgb(255 255 255 / 0.08)" }} aria-hidden>
        {[["left", "18%", "2.25rem"], ["left", "27%", "3.5rem"], ["left", "38%", "3.5rem"], ["right", "30%", "5rem"]].map(([side, top, h]) => (
          <span key={`${side}${top}`} className="absolute w-[3px] rounded-full"
            style={{ [side]: "-3px", top, height: h, background: "linear-gradient(90deg, #2a2b2e, #8d9096 50%, #3a3b3f)" }} />
        ))}
        <div className="h-full w-full rounded-[2.85rem] bg-black p-[7px]">
          <div className="h-full w-full rounded-[2.45rem] bg-[#121214]" />
        </div>
      </div>
      {active && step === "form" && (
        <div aria-hidden className="ch-slide-out pointer-events-none absolute bottom-full left-1/2 mb-3 -translate-x-1/2 xl:top-[17%] xl:bottom-auto xl:left-full xl:mb-0 xl:ml-5 xl:translate-x-0">
          <div className="relative w-max rounded-xl bg-[#c3ff00] px-3.5 py-2 text-black shadow-lg">
            <span className="absolute top-full left-1/2 -mt-1.5 size-3 -translate-x-1/2 rotate-45 bg-[#c3ff00] xl:top-1/2 xl:left-0 xl:mt-0 xl:-ml-1.5 xl:-translate-y-1/2" />
            <p className="relative text-sm font-semibold">Add your info</p>
            <p className="relative text-xs text-black/70">Start with your first name.</p>
          </div>
        </div>
      )}
      <div ref={screenRef} className="absolute inset-[10px] flex flex-col overflow-hidden rounded-[2.45rem] px-4 pt-3 pb-4">
        <div className="flex items-center justify-between text-[0.6875rem] font-medium text-white/70" style={{ opacity: frame }}>
          <span>9:41</span>
          <span className="h-[1.375rem] w-[5.5rem] rounded-full bg-black" aria-hidden />
          <span>Redial</span>
        </div>
        <div className="flex flex-1 flex-col" style={{ opacity: content, visibility: content < 0.02 ? "hidden" : undefined }}>

        <div className="mt-5 flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-full bg-[#c3ff00] text-black"><Phone className="size-4" /></span>
          <div>
            <p className="text-sm font-semibold leading-tight">Redial call demo</p>
            <p className="text-[0.6875rem] text-white/55">About a minute. US numbers.</p>
          </div>
        </div>

        {step === "form" && (
          <form onSubmit={start} className="mt-4 flex flex-1 flex-col gap-2.5">
            <Input aria-label="First name" placeholder="First name" autoComplete="given-name" required maxLength={60} tabIndex={tab} value={f.firstName} onChange={set("firstName")} className={cn("h-9 text-sm", nudge && "ch-hl-pulse")} />
            <Input aria-label="Last name" placeholder="Last name" autoComplete="family-name" required maxLength={60} tabIndex={tab} value={f.lastName} onChange={set("lastName")} className="h-9 text-sm" />
            <Input aria-label="Email" type="email" placeholder="Email" autoComplete="email" required maxLength={254} tabIndex={tab} value={f.email} onChange={set("email")} className="h-9 text-sm" />
            <Input aria-label="Mobile number" type="tel" placeholder="Mobile number" autoComplete="tel-national" required maxLength={20} tabIndex={tab} value={f.phone} onChange={set("phone")} className="h-9 text-sm" />
            {/* Honeypot: hidden from people and screen readers. */}
            <input type="text" name="company" tabIndex={-1} autoComplete="off" value={f.company} onChange={set("company")} className="absolute -left-[9999px] size-px opacity-0" aria-hidden />
            <label className="mt-1 flex items-start gap-2 text-[0.6875rem] leading-snug text-white/65">
              <Checkbox checked={f.consent} onCheckedChange={(v) => setF((x) => ({ ...x, consent: v === true }))} tabIndex={tab} className="mt-0.5" />
              <span>{DEMO_CONSENT}</span>
            </label>
            {error && <p className="text-xs text-red-300" role="alert">{error}</p>}
            <Button type="submit" tabIndex={tab} disabled={busy || !f.consent} className="mt-auto h-10 bg-[#c3ff00] text-black hover:bg-[#d4ff4d]">
              {busy ? <Loader2 className="animate-spin" /> : <Phone />} Call me
            </Button>
          </form>
        )}

        {step === "code" && (
          <form onSubmit={verify} className="mt-4 flex flex-1 flex-col gap-3">
            <p className="text-sm text-white/75">We texted a 6-digit code to {f.phone}. Enter it to get your demo call.</p>
            <Input aria-label="6-digit code" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={6} required tabIndex={tab}
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="h-11 text-center text-lg tracking-[0.4em]" />
            {error && <p className="text-xs text-red-300" role="alert">{error}</p>}
            <button type="button" tabIndex={tab} disabled={busy} onClick={() => start()} className="self-start text-xs text-white/60 underline underline-offset-4 hover:text-white">
              Send a new code
            </button>
            <button type="button" tabIndex={tab} onClick={() => { setStep("form"); setError(""); }} className="self-start text-xs text-white/60 underline underline-offset-4 hover:text-white">
              Change number
            </button>
            <Button type="submit" tabIndex={tab} disabled={busy || code.length !== 6} className="mt-auto h-10 bg-[#c3ff00] text-black hover:bg-[#d4ff4d]">
              {busy && <Loader2 className="animate-spin" />} Verify
            </Button>
          </form>
        )}

        {step === "done" && (
          <div className="mt-6 flex flex-1 flex-col items-center text-center" aria-live="polite">
            <BadgeCheck className="size-10 text-[#c3ff00]" />
            <p className="mt-3 text-base font-semibold">Redial is calling you</p>
            <p className="mt-1 text-sm text-white/65">Pick up, {f.firstName}. Redial&apos;s AI assistant will tell you it&apos;s an AI and that the call is recorded, then let you play a caller to see how it handles your calls.</p>
          </div>
        )}
        </div>
        {/* Glass: a soft highlight across the screen. */}
        <div className="pointer-events-none absolute inset-0 rounded-[2.45rem]" style={{ opacity: frame,
          background: "linear-gradient(115deg, rgb(255 255 255 / 0.07) 0%, rgb(255 255 255 / 0.02) 35%, transparent 55%)" }} aria-hidden />
      </div>
    </div>
  );
}
