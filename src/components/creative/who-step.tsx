"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Building2, Globe, Handshake, Loader2, Megaphone, Palette, Sparkles, Target, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MultiCombobox } from "@/components/ui/multi-combobox";
import { kitForBusiness } from "@/lib/creative/kit-actions";
import type { BrandKit, Business } from "@/lib/creative/types";
import { cn } from "@/lib/utils";

export type Goal = "own" | "their_business" | "pitch_redial";

const GOALS: { id: Goal; label: string; hint: string; icon: typeof Sparkles }[] = [
  { id: "own", label: "For Redial", hint: "An ad for Redial, from your idea.", icon: Sparkles },
  { id: "their_business", label: "Ad for their business", hint: "A sample made for them, in their brand: a door-opener.", icon: Building2 },
  { id: "pitch_redial", label: "Pitch Redial to them", hint: "Redial's ad aimed at their kind of business.", icon: Megaphone },
];

const GROUP_ICON = { Leads: UserPlus, Prospects: Target, Clients: Handshake, Contacts: Building2, "Lead Gen": Globe } as const;
const host = (w: string | null) => { try { return w ? new URL(/^https?:/i.test(w) ? w : `https://${w}`).hostname.replace(/^www\./, "") : null; } catch { return null; } };

export function WhoStep({ goal, setGoal, businesses, kits, businessKey, setBusinessKey, onBack, onNext }: {
  goal: Goal; setGoal: (g: Goal) => void; businesses: Business[]; kits: BrandKit[];
  businessKey: string | null; setBusinessKey: (k: string | null) => void; onBack: () => void; onNext: () => void;
}) {
  const router = useRouter();
  const [reading, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const biz = businesses.find((b) => b.key === businessKey) ?? null;
  const kit = biz ? kits.find((k) => (biz.contactId && k.contact_id === biz.contactId) || (host(k.website) && host(k.website) === host(biz.website))) ?? null : null;

  const readSite = () => start(async () => {
    if (!biz) return;
    setNote(null);
    const r = await kitForBusiness({ name: biz.name, website: biz.website, contactId: biz.contactId });
    if (!r.ok) setNote(r.error);
    router.refresh();
  });

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h2 className="font-semibold">Who is it for?</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {GOALS.map(({ id, label, hint, icon: Icon }) => (
            <button key={id} type="button" onClick={() => setGoal(id)}
              className={cn("flex items-start gap-3 rounded-xl border p-3 text-left transition-colors", goal === id ? "border-foreground bg-muted" : "hover:bg-muted/60")}>
              <Icon className="mt-0.5 size-5 shrink-0" />
              <span><span className="block font-medium">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
            </button>
          ))}
        </div>
      </div>

      {goal !== "own" && (
        <div className="space-y-3">
          <h2 className="font-semibold">The business</h2>
          <MultiCombobox className="md:max-w-xl" label="Business" placeholder="Search leads, prospects, clients and contacts…"
            options={businesses.map((b) => ({ value: b.key, label: b.name, group: b.group, icon: GROUP_ICON[b.group], hint: host(b.website) ?? undefined }))}
            value={businessKey ? [businessKey] : []} onChange={(v) => setBusinessKey(v.at(-1) ?? null)} />
          {biz && (
            <div className="flex flex-wrap items-center gap-4 rounded-xl border p-4 md:max-w-xl">
              {kit?.logo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={kit.logo} alt="" className="h-12 w-24 rounded-md border bg-white object-contain p-1" />
                : <span className="grid h-12 w-24 place-items-center rounded-md bg-muted text-muted-foreground"><Palette className="size-5" /></span>}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium">{biz.name}</p>
                <p className="truncate text-xs text-muted-foreground">{[biz.group, host(biz.website), biz.address].filter(Boolean).join(" · ")}</p>
                {kit ? (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    Brand kit:
                    {(["accent", "bg", "fg"] as const).map((c) => kit.colors[c] && <span key={c} className="size-4 rounded-full border" style={{ background: kit.colors[c] }} />)}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {goal === "their_business"
                      ? biz.website ? "No brand kit yet: one is made from their website when you generate." : "No website on file, so the ad uses colors that suit the idea."
                      : "Redial's ad, aimed at them."}
                  </p>
                )}
                {note && <p className="text-xs text-destructive">{note}</p>}
              </div>
              {goal === "their_business" && biz.website && !kit && (
                <Button size="sm" variant="outline" onClick={readSite} disabled={reading}>
                  {reading ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />} Read their website now
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex justify-between">
        <Button variant="outline" onClick={onBack}><ArrowLeft className="size-4" /> Back</Button>
        <Button onClick={onNext} disabled={goal !== "own" && !biz}>Next <ArrowRight className="size-4" /></Button>
      </div>
    </section>
  );
}
