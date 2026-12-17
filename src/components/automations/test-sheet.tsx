"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, CircleSlash, FlaskConical, Hourglass, Loader2, XCircle } from "lucide-react";
import { ContactSearch } from "@/components/automations/contact-search";
import { Button } from "@/components/ui/button";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { testAutomation } from "@/lib/automations/actions";
import type { ContactHit } from "@/lib/automations/data";
import type { TestLine } from "@/lib/automations/engine";
import type { Automation } from "@/lib/automations/schema";
import { cn } from "@/lib/utils";

// Run the draft once, now, as you. Waits are skipped, emails and texts come
// only to you, and CRM changes are described instead of made.

export const STEP_ICON = {
  done: { icon: CheckCircle2, className: "text-emerald-600 dark:text-emerald-400", label: "Done" },
  skipped: { icon: CircleSlash, className: "text-muted-foreground", label: "Skipped" },
  failed: { icon: XCircle, className: "text-destructive", label: "Failed" },
  waiting: { icon: Hourglass, className: "text-amber-600 dark:text-amber-400", label: "Waiting" },
  started: { icon: Loader2, className: "text-muted-foreground", label: "Interrupted" },
} as const;

export function TestSheet({ open, onOpenChange, automationId, automation, onSelect }: {
  open: boolean; onOpenChange: (o: boolean) => void; automationId: string; automation: Automation; onSelect: (node: string) => void;
}) {
  const [who, setWho] = useState<"me" | "contact">("me");
  const [contact, setContact] = useState<ContactHit | null>(null);
  const [lines, setLines] = useState<TestLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = () => start(async () => {
    setError(null);
    setLines(null);
    const r = await testAutomation(automationId, automation, who === "contact" ? contact?.id ?? null : null);
    if (r.error) setError(r.error);
    else setLines(r.lines ?? []);
  });

  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange} id="automation-test" defaultWidth={480}
      title={<span className="flex items-center gap-2"><FlaskConical className="size-4" /> Test this automation</span>}
      description="Runs the draft on screen once, right now. Waits are skipped, emails and texts come only to you, and CRM changes are described, not made."
      footer={<Button className="w-full" onClick={run} disabled={pending || (who === "contact" && !contact)}>{pending ? <Loader2 className="animate-spin" /> : <FlaskConical />} {pending ? "Running…" : "Run test"}</Button>}>
      <div className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium">Run it as</legend>
          {([["me", "A sample person (you)", "Your name, email and phone fill in the merge fields."], ["contact", "One of your contacts", "Their details fill in the merge fields. Nothing is sent to them."]] as const).map(([v, label, hint]) => (
            <label key={v} className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm", who === v && "border-primary bg-primary/5")}>
              <input type="radio" name="test-who" className="mt-0.5 accent-primary" checked={who === v} onChange={() => setWho(v)} />
              <span><span className="block font-medium">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
            </label>
          ))}
        </fieldset>
        {who === "contact" && <ContactSearch automationId={automationId} selected={contact ? [contact] : []} onToggle={(c) => setContact((cur) => (cur?.id === c.id ? null : c))} />}

        {error && <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
        {lines && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">What happened</p>
            <ol className="space-y-1.5">
              {lines.map((l, i) => {
                const s = STEP_ICON[l.status as keyof typeof STEP_ICON] ?? STEP_ICON.done;
                return (
                  <li key={i}>
                    <button type="button" disabled={!l.node} onClick={() => l.node && onSelect(l.node)} className="flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm hover:bg-muted disabled:hover:bg-transparent">
                      <s.icon className={cn("mt-0.5 size-4 shrink-0", s.className)} aria-label={s.label} />
                      <span className="min-w-0"><span className="block font-medium">{l.label}</span><span className="block text-muted-foreground">{l.detail}</span></span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    </ResponsivePanel>
  );
}
