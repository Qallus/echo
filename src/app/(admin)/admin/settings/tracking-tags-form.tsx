"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveTrackingTags } from "@/lib/admin/actions/tracking";
import { CONVERSIONS, CONVERSION_LABEL, TAG_FIELDS, type Conversion, type TrackingTags } from "@/lib/settings/tracking";

// Admin -> Settings -> Tracking tags: analytics and ad network IDs for the
// public site. They load only after a visitor accepts cookies (Analytics or
// Advertising), and conversions (signup, checkout, booking, lead forms,
// phone taps) are sent to each network that's on.
export function TrackingTagsForm({ initial, readOnly }: { initial: TrackingTags; readOnly: boolean }) {
  const [t, setT] = useState(initial);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const set = (patch: Partial<TrackingTags>) => { setT((x) => ({ ...x, ...patch })); setMsg({}); };
  const setLabel = (c: Conversion, v: string) => set({ adsLabels: { ...t.adsLabels, [c]: v } });

  const group = (g: "analytics" | "ads", title: string, note: string) => (
    <section className="space-y-4 rounded-xl border p-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-xs text-muted-foreground">{note}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {TAG_FIELDS.filter((f) => f.group === g).map((f) => (
          <div key={f.key} className="space-y-1.5">
            <Label htmlFor={`tag-${f.key}`}>{f.label}</Label>
            <Input id={`tag-${f.key}`} value={t[f.key]} placeholder={f.example} disabled={readOnly} autoComplete="off" spellCheck={false}
              onChange={(e) => set({ [f.key]: e.target.value.trim() } as Partial<TrackingTags>)} />
            <p className="text-xs text-muted-foreground">{f.where}</p>
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <form className="max-w-3xl space-y-5" onSubmit={(e) => { e.preventDefault(); start(async () => setMsg(await saveTrackingTags(t))); }}>
      <p className="text-sm text-muted-foreground">
        Tags run on the public website and the sign-up pages only, never inside the dashboard. Visitors see a cookie banner, and each tag loads only after they accept its kind (Analytics or Advertising).
        Visitors whose browser sends Global Privacy Control never get advertising tags. Leave a field empty to turn that tag off.
      </p>
      {group("analytics", "Analytics", "Loads when a visitor accepts Analytics cookies.")}
      {group("ads", "Advertising", "Loads when a visitor accepts Advertising cookies. Page views and the conversions below are sent to each network that's on.")}
      <section className="space-y-4 rounded-xl border p-4">
        <div>
          <h3 className="text-sm font-semibold">Google Ads conversion labels</h3>
          <p className="text-xs text-muted-foreground">Optional. In Google Ads, create a conversion action for each and paste its label (the part after the slash in send_to). Needs the Google Ads tag ID above.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {CONVERSIONS.map((c) => (
            <div key={c} className="space-y-1.5">
              <Label htmlFor={`label-${c}`}>{CONVERSION_LABEL[c]}</Label>
              <Input id={`label-${c}`} value={t.adsLabels[c]} placeholder="AbC-D_efG123" disabled={readOnly || !t.googleAds} autoComplete="off" spellCheck={false}
                onChange={(e) => setLabel(c, e.target.value.trim())} />
            </div>
          ))}
        </div>
      </section>
      {!readOnly && (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
          {(msg.ok || msg.error) && <p role="status" className={msg.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.error ?? msg.ok}</p>}
        </div>
      )}
    </form>
  );
}
