"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pick } from "@/components/ui/pick";
import { Switch } from "@/components/ui/switch";
import { saveVideoLimits } from "@/lib/video/limits-actions";
import type { VideoLimits } from "@/lib/video/limits-shared";

// Admin -> Billing -> Video: open Video calls to users, and its limits.
// No prices here: the bolt-on is a catalog product added when pricing is set.
export function VideoLimitsForm({ initial, hasBoltOn, readOnly }: { initial: VideoLimits; hasBoltOn: boolean; readOnly: boolean }) {
  const [s, setS] = useState(initial);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  return (
    <form className="max-w-xl space-y-5" onSubmit={(e) => { e.preventDefault(); start(async () => setMsg(await saveVideoLimits(s))); }}>
      {!hasBoltOn && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          There&apos;s no Video bolt-on in the catalog yet. When pricing is decided, add one in Catalog with the product id <code>video</code>; until then, &quot;Only with the Video bolt-on&quot; lets no users in.
        </p>
      )}
      <fieldset disabled={readOnly} className="space-y-5">
        <label className="flex items-start gap-3 text-sm">
          <Switch checked={s.open} onCheckedChange={(open) => setS({ ...s, open })} className="mt-0.5" />
          <span>
            <span className="block font-medium">Open Video to users</span>
            <span className="block text-xs text-muted-foreground">Off: only staff see Video. On: the people chosen below get Video in their sidebar and can start, schedule and record meetings. Guests never need an account.</span>
          </span>
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="block font-medium">Who gets it once open</span>
          <Pick label="Who gets Video" value={s.who} onChange={(v) => setS({ ...s, who: v === "bolt_on" ? "bolt_on" : "everyone" })}
            options={[{ value: "everyone", label: "Everyone signed in" }, { value: "bolt_on", label: "Only with the Video bolt-on" }]} />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="block font-medium">People in one meeting</span>
          <Input type="number" min={2} max={50} className="max-w-40" value={s.maxPeople}
            onChange={(e) => setS({ ...s, maxPeople: Math.max(2, Math.min(50, Math.round(Number(e.target.value)) || 2)) })} />
          <span className="block text-xs text-muted-foreground">Host and guests together, 2 to 50. Applies to staff too.</span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <Switch checked={s.recording} onCheckedChange={(recording) => setS({ ...s, recording })} className="mt-0.5" />
          <span>
            <span className="block font-medium">Users can record meetings</span>
            <span className="block text-xs text-muted-foreground">Recordings become transcripts, summaries and action items, and use storage. Staff can always record.</span>
          </span>
        </label>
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
