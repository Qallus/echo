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

export function DemoPhone({ active, className, style }: { active: boolean; className?: string; style?: React.CSSProperties }) {
  const [step, setStep] = useState<Step>("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [id, setId] = useState("");
  const [f, setF] = useState({ firstName: "", lastName: "", email: "", phone: "", company: "", consent: false });
  const [code, setCode] = useState("");
  const tab = active ? 0 : -1;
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
    <div className={cn("dark absolute top-1/2 left-1/2 aspect-[9/19.5] h-[min(36rem,72svh)] rounded-[2.75rem] border border-white/15 bg-[#0b0b0c] p-2.5 text-foreground ch-sh", className)}
      style={style} aria-hidden={!active} inert={!active}>
      <div className="flex h-full flex-col overflow-hidden rounded-[2.25rem] bg-[#121214] px-4 pt-3 pb-4">
        <div className="flex items-center justify-between text-[0.6875rem] font-medium text-white/70">
          <span>9:41</span>
          <span className="h-5 w-20 rounded-full bg-black" aria-hidden />
          <span>Redial</span>
        </div>

        <div className="mt-5 flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-full bg-[#c3ff00] text-black"><Phone className="size-4" /></span>
          <div>
            <p className="text-sm font-semibold leading-tight">Get a call from Ara</p>
            <p className="text-[0.6875rem] text-white/55">About a minute. US numbers.</p>
          </div>
        </div>

        {step === "form" && (
          <form onSubmit={start} className="mt-4 flex flex-1 flex-col gap-2.5">
            <div className="grid grid-cols-2 gap-2">
              <Input aria-label="First name" placeholder="First name" autoComplete="given-name" required maxLength={60} tabIndex={tab} value={f.firstName} onChange={set("firstName")} className="h-9 text-sm" />
              <Input aria-label="Last name" placeholder="Last name" autoComplete="family-name" required maxLength={60} tabIndex={tab} value={f.lastName} onChange={set("lastName")} className="h-9 text-sm" />
            </div>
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
            <p className="text-sm text-white/75">We texted a 6-digit code to {f.phone}. Enter it so Ara knows it&apos;s really you.</p>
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
            <p className="mt-3 text-base font-semibold">Ara is calling you</p>
            <p className="mt-1 text-sm text-white/65">Pick up, {f.firstName}. Ara will tell you she&apos;s an AI and that the call is recorded, then talk with you for about a minute.</p>
          </div>
        )}
      </div>
    </div>
  );
}
