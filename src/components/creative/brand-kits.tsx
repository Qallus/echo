"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Palette, Plus, X } from "lucide-react";
import { CollectionView } from "@/components/collection/collection-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { archiveBrandKits } from "@/lib/creative/kit-actions";
import type { BrandKit } from "@/lib/creative/types";
import { KitForm } from "./brand-kit-form";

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
        <div className="rounded-xl border p-4 md:max-w-2xl">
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
        badge={(k) => (k.is_default ? <Badge variant="secondary">House style</Badge> : null)}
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
