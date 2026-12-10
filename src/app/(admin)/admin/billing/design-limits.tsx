"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveDesignLimits } from "@/lib/creative/limits-actions";
import type { DesignLimits } from "@/lib/creative/limits-shared";

const dollars = (c: number) => `$${(c / 100).toFixed(2)}`;

// Admin -> Billing -> Design: who gets how many AI pictures, and the monthly
// cap on all Design AI spend.
export function DesignLimitsForm({ initial, spentCents, hasBoltOn, readOnly }: { initial: DesignLimits; spentCents: number; hasBoltOn: boolean; readOnly: boolean }) {
  const [s, setS] = useState(initial);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const field = (key: Exclude<keyof DesignLimits, "open">, label: string, hint: string, opts: { money?: boolean } = {}) => (
    <label className="block space-y-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <Input type="number" min={0} step={opts.money ? 1 : 1} className="max-w-40"
        value={opts.money ? s[key] / 100 : s[key]}
        onChange={(e) => setS({ ...s, [key]: Math.max(0, Math.round(Number(e.target.value) * (opts.money ? 100 : 1))) })} />
      <span className="block text-xs text-muted-foreground">{hint}</span>
    </label>
  );
  return (
    <form className="max-w-xl space-y-5" onSubmit={(e) => { e.preventDefault(); start(async () => setMsg(await saveDesignLimits(s))); }}>
      <div className="rounded-lg border p-3 text-sm">
        <p><span className="font-medium">Design AI this month:</span> {dollars(spentCents)} of {dollars(s.monthlyCapCents)}</p>
        <p className="text-xs text-muted-foreground">Pictures cost about 6¢ each; words and edits cost a fraction of a cent. Layouts, sizes, print files and vector mockups are free.</p>
      </div>
      {!hasBoltOn && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          There&apos;s no Design bolt-on in the catalog yet, so only staff and the free trial can use Design&apos;s AI. When pricing is decided, add a bolt-on in Catalog with the product id <code>design</code>.
        </p>
      )}
      <fieldset disabled={readOnly} className="space-y-5">
        <label className="flex items-start gap-3 text-sm">
          <Switch checked={s.open} onCheckedChange={(open) => setS({ ...s, open })} className="mt-0.5" />
          <span>
            <span className="block font-medium">Open Design to users</span>
            <span className="block text-xs text-muted-foreground">Off: only staff see Design. On: everyone gets Design in their sidebar, with the free trial below, and the bolt-on&apos;s pictures once they buy it. Each person&apos;s designs are private to them.</span>
          </span>
        </label>
        {field("trialDesigns", "Free designs", "New designs anyone can start before buying, once.")}
        {field("trialPictures", "Free AI pictures", "AI pictures on the free trial, once (a new design paints up to 3).")}
        {field("monthlyPictures", "AI pictures a month per Design bolt-on", "Two bolt-ons give twice as many.")}
        {field("monthlyCapCents", "Monthly Design AI spend cap ($)", "All Design AI stops for everyone, staff included, once this month's spend reaches this. It resets on the 1st.", { money: true })}
        {!readOnly && (
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending}>Save</Button>
            {msg.ok && <span role="status" className="text-sm text-emerald-600">{msg.ok}</span>}
            {msg.error && <span role="alert" className="text-sm text-destructive">{msg.error}</span>}
          </div>
        )}
      </fieldset>
    </form>
  );
}
