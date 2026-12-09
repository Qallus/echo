"use client";

import { useState, useTransition } from "react";
import { Play, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { saveSearch } from "@/lib/lead-gen/actions";
import { FINGERPRINT_CATEGORIES, TERM_IDEAS, type Fingerprint, type LeadGenSearch, type SearchInput } from "@/lib/lead-gen/types";
import { cn } from "@/lib/utils";

// A Lead Gen search, in a side sheet: what to look for (search terms,
// Google categories, specific businesses, websites), where (city, state,
// ZIP, radius), which software counts as a match, and filters. Save, or
// Save and run.

const split = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
const join = (a: string[], sep = ", ") => a.join(sep);
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

export function SearchForm({ search, prints, pageCents, onClose, onSaved }: {
  search?: LeadGenSearch; prints: Fingerprint[]; pageCents: number; onClose: () => void; onSaved: (id: string, run: boolean) => void;
}) {
  const [f, setF] = useState({
    name: search?.name ?? "", terms: join(search?.terms ?? []), categories: join(search?.categories ?? []),
    business_names: join(search?.business_names ?? [], "\n"), urls: join(search?.urls ?? [], "\n"),
    city: search?.city ?? "", state: search?.state ?? "", zip: search?.zip ?? "", radius: search?.radius_miles ? String(search.radius_miles) : "",
    pages: search?.pages ?? 1, minRating: search?.min_rating != null ? String(search.min_rating) : "", minReviews: search?.min_reviews != null ? String(search.min_reviews) : "",
    requireWebsite: search?.require_website ?? true, notes: search?.notes ?? "",
  });
  const [software, setSoftware] = useState<Set<string>>(new Set(search?.software ?? []));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  const terms = split(f.terms), cats = split(f.categories), names = split(f.business_names);
  const queries = new Set([...terms, ...cats]).size + names.length;
  const estimate = queries * f.pages * pageCents;
  const addIdea = (i: string) => !terms.some((t) => t.toLowerCase() === i.toLowerCase()) && set({ terms: [...terms, i].join(", ") });
  const toggle = (slug: string) => setSoftware((s) => { const n = new Set(s); if (n.has(slug)) n.delete(slug); else n.add(slug); return n; });

  const save = (run: boolean) => start(async () => {
    setError(null);
    const input: SearchInput = {
      name: f.name || [terms[0] ?? cats[0] ?? names[0], f.city || f.zip].filter(Boolean).join(" · ") || "Lead Gen search",
      terms, categories: cats, business_names: names, urls: split(f.urls),
      city: f.city || null, state: f.state || null, zip: f.zip || null, radius_miles: f.radius ? Number(f.radius) : null,
      software: [...software], pages: f.pages, min_rating: f.minRating ? Number(f.minRating) : null, min_reviews: f.minReviews ? Number(f.minReviews) : null,
      require_website: f.requireWebsite, notes: f.notes || null,
    };
    const r = await saveSearch(input, search?.id);
    if (r.error || !r.id) { setError(r.error ?? "Couldn't save."); return; }
    onSaved(r.id, run);
  });

  const byCat = FINGERPRINT_CATEGORIES.map((c) => ({ ...c, items: prints.filter((p) => p.category === c.id && p.active) })).filter((c) => c.items.length && c.id !== "website"); // platforms aren't matches

  return (
    <ResponsivePanel open onOpenChange={(o) => !o && onClose()} id="lead-gen-search" defaultWidth={720} fullHeight
      title={search ? "Edit search" : "New Lead Gen search"}
      description="Find businesses on Google Maps, then read each website for the software it uses."
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-muted-foreground">
            {queries ? `${queries} ${queries === 1 ? "search" : "searches"} × ${f.pages} ${f.pages === 1 ? "page" : "pages"}, about ${money(estimate)} on Google` : "Websites only: no Google cost"}
          </span>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="outline" disabled={pending} onClick={() => save(false)}><Save /> Save</Button>
          <Button disabled={pending} onClick={() => save(true)}><Play /> {pending ? "Saving…" : "Save and run"}</Button>
        </div>
      }>
      <div className="space-y-6">
        {error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        <Field label="Name" htmlFor="lg-name" hint="Optional. We'll name it from the first term and place.">
          <Input id="lg-name" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Phoenix event venues" />
        </Field>

        <Group title="What to look for">
          <Field label="Search terms" htmlFor="lg-terms" hint="Comma separated. Each one is its own Google Maps search.">
            <Input id="lg-terms" value={f.terms} onChange={(e) => set({ terms: e.target.value })} placeholder="event venue, wedding venue, private dining" />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {TERM_IDEAS.map((i) => (
                <button key={i} type="button" onClick={() => addIdea(i)} className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-muted">+ {i}</button>
              ))}
            </div>
          </Field>
          <Field label="Categories" htmlFor="lg-cats" hint="Google business categories, like Banquet hall or Day spa.">
            <Input id="lg-cats" value={f.categories} onChange={(e) => set({ categories: e.target.value })} placeholder="Banquet hall, Event venue" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business names" htmlFor="lg-names" hint="One per line. Finds that business near the place below.">
              <Textarea id="lg-names" rows={3} value={f.business_names} onChange={(e) => set({ business_names: e.target.value })} placeholder={"The Clayton House\nSaguaro Hall"} />
            </Field>
            <Field label="Websites to check" htmlFor="lg-urls" hint="One per line. Read directly, no Google search.">
              <Textarea id="lg-urls" rows={3} value={f.urls} onChange={(e) => set({ urls: e.target.value })} placeholder={"examplevenue.com\nhttps://anotherplace.com"} />
            </Field>
          </div>
        </Group>

        <Group title="Where">
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr]">
            <Field label="City" htmlFor="lg-city"><Input id="lg-city" value={f.city} onChange={(e) => set({ city: e.target.value })} placeholder="Phoenix" /></Field>
            <Field label="State" htmlFor="lg-state"><Input id="lg-state" value={f.state} onChange={(e) => set({ state: e.target.value })} placeholder="AZ" /></Field>
            <Field label="ZIP" htmlFor="lg-zip"><Input id="lg-zip" inputMode="numeric" value={f.zip} onChange={(e) => set({ zip: e.target.value })} placeholder="85004" /></Field>
            <Field label="Within (miles)" htmlFor="lg-radius"><Input id="lg-radius" type="number" min={1} max={100} value={f.radius} onChange={(e) => set({ radius: e.target.value })} placeholder="Any" /></Field>
          </div>
        </Group>

        <Group title="Software that counts as a match" hint={software.size ? `${software.size} picked` : "None picked: any software we recognize counts."}>
          <div className="space-y-4">
            {byCat.map((c) => (
              <div key={c.id}>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">{c.label}</p>
                <div className="flex flex-wrap gap-1.5">
                  {c.items.map((p) => {
                    const on = software.has(p.slug);
                    return (
                      <button key={p.slug} type="button" aria-pressed={on} onClick={() => toggle(p.slug)}
                        className={cn("rounded-full border px-3 py-1 text-sm transition-colors", on ? "border-foreground bg-foreground text-background" : "hover:bg-muted")}>
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </Group>

        <Group title="Filters">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Pages per search" htmlFor="lg-pages" hint="20 businesses a page, up to 60.">
              <select id="lg-pages" value={f.pages} onChange={(e) => set({ pages: Number(e.target.value) })} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {[1, 2, 3].map((n) => <option key={n} value={n}>{n} ({n * 20} max)</option>)}
              </select>
            </Field>
            <Field label="Lowest rating" htmlFor="lg-rating"><Input id="lg-rating" type="number" step="0.1" min={0} max={5} value={f.minRating} onChange={(e) => set({ minRating: e.target.value })} placeholder="Any" /></Field>
            <Field label="Fewest reviews" htmlFor="lg-reviews"><Input id="lg-reviews" type="number" min={0} value={f.minReviews} onChange={(e) => set({ minReviews: e.target.value })} placeholder="Any" /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.requireWebsite} onCheckedChange={(v) => set({ requireWebsite: v })} /> Only businesses with a website</label>
        </Group>

        <Field label="Notes" htmlFor="lg-notes">
          <Textarea id="lg-notes" rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Why this list, who it's for…" />
        </Field>
      </div>
    </ResponsivePanel>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-xl border p-4">
      <legend className="px-1 text-sm font-medium">{title}</legend>
      {hint && <p className="-mt-1 text-xs text-muted-foreground">{hint}</p>}
      {children}
    </fieldset>
  );
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
