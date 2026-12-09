"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Globe, Loader2, Palette, Plus, Save, Upload, X } from "lucide-react";
import { CollectionView } from "@/components/collection/collection-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { archiveBrandKits, fillKitFromWebsite, saveBrandKit, uploadKitLogo } from "@/lib/creative/kit-actions";
import type { BrandKit } from "@/lib/creative/types";

const COLOR_FIELDS = [
  { id: "accent", label: "Brand color" }, { id: "accentFg", label: "Text on brand color" },
  { id: "bg", label: "Panel" }, { id: "fg", label: "Text on panel" },
] as const;
const host = (w: string | null) => { try { return w ? new URL(w).hostname.replace(/^www\./, "") : null; } catch { return w; } };

function Swatches({ k }: { k: BrandKit }) {
  const list = COLOR_FIELDS.map((c) => k.colors[c.id]).filter(Boolean);
  if (!list.length) return <span className="text-xs text-muted-foreground">No colors yet</span>;
  return <span className="flex gap-1">{list.map((c, i) => <span key={i} className="size-4 rounded-full border" style={{ background: c }} />)}</span>;
}

// Brand Kits: each business's logo, colors, voice and facts. Made from their
// website when you design for them, or by hand here.
export function BrandKits({ kits }: { kits: BrandKit[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-4">
      {adding && (
        <div className="rounded-xl border p-4 md:max-w-xl">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">New brand kit</h2>
            <Button size="icon-sm" variant="ghost" aria-label="Close" onClick={() => setAdding(false)}><X className="size-4" /></Button>
          </div>
          <KitForm onSaved={() => { setAdding(false); router.refresh(); }} />
        </div>
      )}
      <CollectionView<BrandKit>
        items={kits}
        storageKey="design-brand-kits"
        defaultView="cards"
        noun={["brand kit", "brand kits"]}
        empty="No brand kits yet. They're made from a business's website when you design for them, or add one here."
        getId={(k) => k.id}
        title={(k) => k.name}
        subtitle={(k) => host(k.website) ?? "No website"}
        media={(k) => k.logo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={k.logo} alt="" className="h-12 w-16 shrink-0 rounded-md border bg-white object-contain p-1" />
          : <span className="grid h-12 w-16 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><Palette className="size-4" /></span>}
        badge={(k) => (k.is_default ? <Badge variant="secondary">Default</Badge> : null)}
        meta={(k) => <Swatches k={k} />}
        searchText={(k) => [k.name, k.website, k.voice, k.notes].filter(Boolean).join(" ")}
        columns={[
          { id: "name", label: "Brand kit", cell: (k) => k.name, sort: (k) => k.name.toLowerCase() },
          { id: "site", label: "Website", cell: (k) => host(k.website) ?? "" },
          { id: "colors", label: "Colors", cell: (k) => <Swatches k={k} /> },
          { id: "updated", label: "Updated", cell: (k) => new Date(k.updated_at).toLocaleDateString(), sort: (k) => k.updated_at },
        ]}
        actions={[{ label: "Archive", icon: Archive, run: async (rows) => { await archiveBrandKits(rows.map((r) => r.id)); router.refresh(); } }]}
        preview={(k, close) => <KitForm kit={k} onSaved={() => { close(); router.refresh(); }} />}
        toolbar={<Button size="sm" onClick={() => setAdding(true)}><Plus className="size-4" /> New brand kit</Button>}
      />
    </div>
  );
}

function KitForm({ kit, onSaved }: { kit?: BrandKit; onSaved: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(kit?.name ?? "");
  const [website, setWebsite] = useState(kit?.website ?? "");
  const [colors, setColors] = useState<Record<string, string>>({ ...kit?.colors });
  const [voice, setVoice] = useState(kit?.voice ?? "");
  const [notes, setNotes] = useState(kit?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);

  const save = () => start(async () => {
    setError(null);
    const r = await saveBrandKit({ id: kit?.id, name, website, colors, voice, notes });
    if (!r.ok) { setError(r.error); return; }
    onSaved();
  });
  const read = () => start(async () => {
    if (!kit) return;
    setError(null);
    const saved = await saveBrandKit({ id: kit.id, name, website, colors, voice, notes });
    if (!saved.ok) { setError(saved.error); return; }
    const r = await fillKitFromWebsite(kit.id);
    if (!r.ok) setError(r.error);
    router.refresh();
    onSaved();
  });
  const upload = (f: File) => start(async () => {
    if (!kit) return;
    const form = new FormData();
    form.set("file", f);
    const r = await uploadKitLogo(kit.id, form);
    if (!r.ok) { setError(r.error); return; }
    router.refresh();
    onSaved();
  });

  return (
    <div className="space-y-4">
      {kit && (
        <div className="flex items-center gap-3">
          {kit.logo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={kit.logo} alt="Logo" className="h-16 w-28 rounded-md border bg-white object-contain p-1" />
            : <span className="grid h-16 w-28 place-items-center rounded-md bg-muted text-xs text-muted-foreground">No logo</span>}
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
          <Button size="sm" variant="outline" disabled={busy} onClick={() => file.current?.click()}><Upload className="size-4" /> Upload logo</Button>
        </div>
      )}
      <div className="space-y-1.5"><Label htmlFor="kit-name">Name</Label><Input id="kit-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></div>
      <div className="space-y-1.5">
        <Label htmlFor="kit-site">Website</Label>
        <div className="flex gap-2">
          <Input id="kit-site" value={website} placeholder="example.com" onChange={(e) => setWebsite(e.target.value)} />
          {kit && <Button variant="outline" disabled={busy || !website} onClick={read}><Globe className="size-4" /> Read it</Button>}
        </div>
        <p className="text-xs text-muted-foreground">Reading the website fills in a missing logo, colors and facts (phone, address).</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {COLOR_FIELDS.map((c) => (
          <label key={c.id} className="flex items-center gap-2 text-sm">
            <input type="color" value={colors[c.id] ?? "#888888"} onChange={(e) => setColors((x) => ({ ...x, [c.id]: e.target.value }))} className="size-8 cursor-pointer rounded border bg-transparent" />
            {c.label}
          </label>
        ))}
      </div>
      <div className="space-y-1.5"><Label htmlFor="kit-voice">Voice and tone</Label><Textarea id="kit-voice" rows={2} value={voice} maxLength={4000} placeholder="Friendly, family-run, a little playful. Never say 'cheap'." onChange={(e) => setVoice(e.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor="kit-notes">Facts and notes</Label><Textarea id="kit-notes" rows={4} value={notes} maxLength={4000} placeholder="Phone, address, hours, best sellers…" onChange={(e) => setNotes(e.target.value)} /></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button onClick={save} disabled={busy || !name.trim()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save</Button>
    </div>
  );
}
