"use client";

import Link from "next/link";
import { useState } from "react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { RedialUsage } from "@/lib/redial/usage";
import { cn } from "@/lib/utils";

const isOut = (u: RedialUsage) => u.remaining_seconds < 30;

// "Add minutes" in the Calls button row: opens the month's screening minutes
// and a way to get more.
export function AddMinutesButton({ usage }: { usage: RedialUsage }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={isOut(usage) ? "default" : "outline"} size="sm" className="shrink-0" onClick={() => setOpen(true)}><Clock /> Add minutes</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Screening minutes">
          <UsageBar usage={usage} />
        </DialogContent>
      </Dialog>
    </>
  );
}

// "12 of 50 screening minutes used this month", with a way to get more.
export function UsageBar({ usage: u, className }: { usage: RedialUsage; className?: string }) {
  if (u.unlimited) {
    return (
      <div className={cn("stat-card rounded-xl border p-3 text-sm", className)}>
        <span className="font-medium">Unlimited screening minutes.</span>{" "}
        <span className="text-muted-foreground"><span className="tabular-nums">{u.used_minutes}</span> used this month.</span>
      </div>
    );
  }
  const pct = u.allowance ? Math.min(100, (u.used_minutes / u.allowance) * 100) : 100;
  const out = isOut(u);
  return (
    <div className={cn("stat-card flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border p-3", out && "border-destructive/40 bg-destructive/5", className)}>
      <div className="min-w-48 flex-1 space-y-1.5">
        <p className="text-sm">
          <span className="font-medium tabular-nums">{u.used_minutes}</span> of <span className="tabular-nums">{u.allowance}</span> screening minutes used this month
          {u.pack_minutes > 0 && <span className="text-muted-foreground"> (includes {u.pack_minutes} pack minutes)</span>}
        </p>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={u.allowance} aria-valuenow={u.used_minutes} aria-label="Screening minutes used">
          <div className={cn("h-full rounded-full", out ? "bg-destructive" : pct >= 80 ? "bg-amber-500" : "bg-primary")} style={{ width: `${pct}%` }} />
        </div>
        {out && <p className="text-xs text-destructive">Unknown callers go to voicemail until your minutes reset next month.</p>}
        {u.free && !out && <p className="text-xs text-muted-foreground">Free trial minutes. A Redial plan adds more every month.</p>}
      </div>
      <Button size="sm" variant={out ? "default" : "outline"} nativeButton={false} render={<Link href="/pricing" />}>{u.free ? "Get Redial" : "Add minutes"}</Button>
    </div>
  );
}
