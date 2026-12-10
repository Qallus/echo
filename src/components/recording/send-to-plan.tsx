"use client";

import { useState, useTransition } from "react";
import { ListPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Pick } from "@/components/ui/pick";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { sendActionItemsToPlan } from "@/lib/plans/from-recording";

// "Send to plan" on a recording's action items: pick a plan and the items,
// and they become tasks there (never twice on the same plan).

type Item = { id: string; text: string; owner: string };

export function SendToPlan({ plans, items }: { plans: { id: string; name: string }[]; items: Item[] }) {
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState(plans[0]?.id ?? "");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  if (!plans.length || !items.length) return null;

  const show = (v: boolean) => { setOpen(v); if (v) { setPicked(new Set(items.map((i) => i.id))); setMsg(null); } };
  const toggle = (id: string, on: boolean) => setPicked((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const send = () => start(async () => setMsg(await sendActionItemsToPlan(plan, [...picked])));

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => show(true)}><ListPlus /> Send to plan</Button>
      <Sheet open={open} onOpenChange={show}>
        <SheetContent className="w-full overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="p-0">
            <SheetTitle>Send to plan</SheetTitle>
            <SheetDescription>The items you pick become tasks on the plan. Items already there are skipped.</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-4">
            <Pick label="Plan" value={plan} onChange={setPlan} options={plans.map((p) => ({ value: p.id, label: p.name }))} />
            <div className="space-y-2">
              {items.map((i) => (
                <label key={i.id} className="flex cursor-pointer items-start gap-3 text-sm">
                  <Checkbox className="mt-0.5" checked={picked.has(i.id)} onCheckedChange={(v) => toggle(i.id, !!v)} />
                  <span>{i.text} <span className="text-muted-foreground">@{i.owner}</span></span>
                </label>
              ))}
            </div>
            {msg && <p className={msg.error ? "text-sm text-destructive" : "text-sm text-emerald-600"}>{msg.error ?? msg.ok}</p>}
            <Button className="w-full" disabled={pending || !plan || !picked.size} onClick={send}>
              {pending ? "Sending…" : `Add ${picked.size} task${picked.size === 1 ? "" : "s"}`}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
