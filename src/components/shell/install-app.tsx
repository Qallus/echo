"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Check, ChevronDown, CircleCheck, Copy, Download, Hand, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { installGuide, installPhase, isStandalone, startInstall, subscribeInstall, type Guide, type InstallPhase } from "@/components/shell/install-store";

// "Install app": installs Redial as an app (PWA). Tapping it always opens a
// window that says what's happening now and what to do next. Used on the
// dashboard, in the sidebar, the website menu, footer and app-store window.

const noop = () => () => {};

export function InstallAppButton({ className, label = "Install app", hideWhenInstalled = false, variant = "outline", size = "sm" }: {
  className?: string; label?: string; hideWhenInstalled?: boolean; variant?: "outline" | "default" | "ghost"; size?: "sm" | "default";
}) {
  const [open, setOpen] = useState(false);
  const phase = useSyncExternalStore(subscribeInstall, installPhase, () => "idle" as InstallPhase);
  const inApp = useSyncExternalStore(noop, isStandalone, () => false);

  if (inApp) return hideWhenInstalled ? null : <Button variant={variant} size={size} disabled className={className}><Check /> Installed</Button>;
  const busy = phase === "asking" || phase === "installing";
  return (
    <div className={className ? `min-w-0 ${className}` : "min-w-0"}>
      <Button variant={variant} size={size} className="w-full" aria-haspopup="dialog" onClick={() => { startInstall(); setOpen(true); }}>
        {busy ? <LoaderCircle className="animate-spin" /> : phase === "done" ? <Check /> : <Download />}
        {busy ? "Installing…" : phase === "done" ? "Installed" : label}
      </Button>
      <InstallPanel open={open} onOpenChange={setOpen} phase={phase} />
    </div>
  );
}

const TITLE: Record<InstallPhase, string> = {
  idle: "Install Redial", asking: "Tap Install on your screen", installing: "Installing Redial…", done: "Redial is installed", cancelled: "Redial wasn't installed", manual: "Install Redial in 4 steps",
};

function InstallPanel({ open, onOpenChange, phase }: { open: boolean; onOpenChange: (o: boolean) => void; phase: InstallPhase }) {
  // After a while with no answer from the browser, show the steps by hand too.
  const [slow, setSlow] = useState<InstallPhase>();
  useEffect(() => {
    if (!open || (phase !== "asking" && phase !== "installing")) return;
    const t = setTimeout(() => setSlow(phase), phase === "asking" ? 6000 : 30_000);
    return () => clearTimeout(t);
  }, [open, phase]);
  const isSlow = slow === phase;
  const guide = open ? installGuide(navigator.userAgent, navigator.maxTouchPoints) : null;
  const close = () => onOpenChange(false);

  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange} id="install-app" defaultWidth={440} title={TITLE[phase]}
      footer={<Button size="lg" variant={phase === "done" ? "default" : "outline"} className="w-full" onClick={close}>{phase === "done" ? "Got it" : "Close"}</Button>}>
      <div className="space-y-5 pb-2" role="status">
        {phase === "asking" && <>
          <Big icon={<Hand className="size-8" />} text="Your browser is asking if you want to install Redial." sub="Tap Install in that box." />
          {isSlow && guide && <div className="space-y-3 border-t pt-4"><p className="font-semibold">Don&apos;t see a box? Do this:</p><Steps guide={guide} /></div>}
        </>}
        {phase === "installing" && <>
          <Big icon={<LoaderCircle className="size-8 animate-spin" />} text="Your phone or computer is adding Redial now." sub="This can take up to a minute. You can keep using this page." />
          {isSlow && <><p className="rounded-xl border p-4 text-sm">Still waiting? It may already be done. Look for Redial on your home screen or in your apps.</p><Find /></>}
        </>}
        {phase === "done" && <>
          <Big good icon={<CircleCheck className="size-8" />} text="All done. Redial is on your device." sub="Open it from the Redial icon, then sign in once." />
          <Find />
        </>}
        {phase === "cancelled" && guide && <>
          <p>You closed the install box, so nothing was added. To try again, do this:</p>
          <Steps guide={guide} />
        </>}
        {(phase === "manual" || phase === "idle") && guide && <>
          <p className="text-muted-foreground">{guide.wrongBrowser ? "Redial can't be installed from here. Use these steps." : "Your browser needs you to do this part. It takes about 20 seconds."}</p>
          <Steps guide={guide} />
          {!guide.wrongBrowser && <p className="text-sm text-muted-foreground">Already installed it? Look for the Redial icon on your home screen or in your apps.</p>}
        </>}
      </div>
    </ResponsivePanel>
  );
}

function Big({ icon, text, sub, good }: { icon: React.ReactNode; text: string; sub: string; good?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl bg-muted/60 p-6 text-center">
      <span className={good ? "text-emerald-700 dark:text-emerald-400" : ""}>{icon}</span>
      <p className="text-lg font-semibold text-balance">{text}</p>
      <p className="text-balance text-muted-foreground">{sub}</p>
    </div>
  );
}

// What the icon looks like and where it lands.
function Find() {
  return (
    <div className="flex items-center gap-4 rounded-2xl border p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192.png" alt="The Redial app icon" width={56} height={56} className="size-14 shrink-0 rounded-xl border" />
      <p className="text-sm"><span className="block font-semibold">Look for this icon</span>On a phone: your home screen or app list. On a computer: your desktop, Dock or Start menu.</p>
    </div>
  );
}

function Steps({ guide }: { guide: Guide }) {
  const [copied, setCopied] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">{guide.where}</p>
      <ol className="space-y-3">
        {guide.steps.map((s, i) => (
          <li key={s} className="flex gap-3"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background">{i + 1}</span><span className="pt-0.5">{s}</span></li>
        ))}
      </ol>
      {guide.help && (
        <details className="group rounded-2xl border" open={helpOpen} onToggle={(e) => setHelpOpen(e.currentTarget.open)}>
          <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 font-semibold"><span className="flex-1">Don&apos;t see Add to Home screen?</span><ChevronDown className="size-4 transition-transform group-open:rotate-180" /></summary>
          <dl className="space-y-4 border-t p-4 text-sm">
            {guide.help.map((h) => <div key={h.q}><dt className="font-semibold">{h.q}</dt><dd className="text-muted-foreground">{h.a}</dd></div>)}
          </dl>
        </details>
      )}
      {(guide.wrongBrowser || helpOpen) && (
        <Button variant="outline" className="w-full" onClick={() => navigator.clipboard.writeText(window.location.origin).then(() => setCopied(true)).catch(() => {})}>
          {copied ? <><Check /> Copied</> : <><Copy /> Copy link</>}
        </Button>
      )}
    </div>
  );
}
