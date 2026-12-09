"use client";

import Link from "next/link";
import { CircleDot, Download, FileStack, ImageIcon, PenLine, Plus, Sparkles } from "lucide-react";
import { CollectionView, type CollectionFilter } from "@/components/collection/collection-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { sizeById } from "@/lib/creative/sizes";
import { CREATIVE_SOURCES, CREATIVE_STATUSES, CREATIVE_TYPES, sourceLabel, statusLabel, typeLabel, type Creative } from "@/lib/creative/types";

const render = (c: Creative, size: string, max?: number) => `/api/creative/render?v=${c.current_version_id}&size=${size}${max ? `&max=${max}` : ""}`;
const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

// Every design made in Design: search, grouped filters, sort and the usual views.
export function CreativeLibrary({ items }: { items: Creative[] }) {
  const filters: CollectionFilter<Creative>[] = [
    { id: "active", label: "All but archived", test: (c) => c.status !== "archived" },
    ...CREATIVE_STATUSES.map((s) => ({ id: `st-${s.id}`, label: s.label, group: "Status", icon: CircleDot, test: (c: Creative) => c.status === s.id })),
    ...CREATIVE_TYPES.map((t) => ({ id: `ty-${t.id}`, label: t.label, group: "Type", icon: ImageIcon, test: (c: Creative) => c.type === t.id })),
    ...CREATIVE_SOURCES.map((s) => ({ id: `so-${s.id}`, label: s.label, group: "Made from", icon: Sparkles, test: (c: Creative) => c.source === s.id })),
  ];

  return (
    <CollectionView<Creative>
      items={items}
      storageKey="design-library"
      defaultView="cards"
      noun={["design", "designs"]}
      empty="No designs yet. Start one in New Design."
      getId={(c) => c.id}
      title={(c) => c.title}
      subtitle={(c) => [typeLabel(c.type), c.business].filter(Boolean).join(" · ")}
      media={(c) => c.current_version_id && c.sizes[0]
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={render(c, c.sizes[0], 320)} alt="" loading="lazy" className="h-24 w-20 shrink-0 rounded-lg border bg-muted object-cover object-top" />
        : <span className="grid h-24 w-20 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><FileStack className="size-5" /></span>}
      badge={(c) => <Badge variant="secondary">{statusLabel(c.status)}</Badge>}
      meta={(c) => <span className="text-xs text-muted-foreground">{c.sizes.length} size{c.sizes.length === 1 ? "" : "s"} · {date(c.updated_at)}</span>}
      searchText={(c) => [c.title, c.prompt, c.business, c.brandKit, typeLabel(c.type), ...c.tags].filter(Boolean).join(" ")}
      filters={filters}
      date={(c) => c.scheduled_at}
      board={{ lanes: CREATIVE_STATUSES.map((s) => ({ id: s.id, label: s.label })), lane: (c) => c.status }}
      columns={[
        { id: "title", label: "Design", cell: (c) => c.title, sort: (c) => c.title.toLowerCase() },
        { id: "type", label: "Type", cell: (c) => typeLabel(c.type), sort: (c) => typeLabel(c.type) },
        { id: "business", label: "Business", cell: (c) => c.business ?? "Redial", sort: (c) => c.business ?? "" },
        { id: "source", label: "Made from", cell: (c) => sourceLabel(c.source) },
        { id: "status", label: "Status", cell: (c) => statusLabel(c.status), sort: (c) => c.status },
        { id: "updated", label: "Updated", cell: (c) => date(c.updated_at), sort: (c) => c.updated_at },
      ]}
      preview={(c) => <SizesPreview c={c} />}
      toolbar={<Button size="sm" render={<Link href="/design/new" />} nativeButton={false}><Plus className="size-4" /> New design</Button>}
    />
  );
}

// Every size of the design's current version, each with a download.
function SizesPreview({ c }: { c: Creative }) {
  if (!c.current_version_id) return <p className="text-sm text-muted-foreground">No picture was kept for this design yet.</p>;
  return (
    <div className="space-y-5">
      <Button render={<Link href={`/design/${c.id}`} />} nativeButton={false}><PenLine className="size-4" /> Edit design</Button>
      {c.prompt && <p className="text-sm text-muted-foreground">{c.prompt}</p>}
      {c.sizes.map((id) => {
        const s = sizeById(id);
        if (!s) return null;
        return (
          <figure key={id} className="space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={render(c, id, 900)} alt={s.label} loading="lazy" className="w-full rounded-lg border bg-muted" style={{ aspectRatio: `${s.w} / ${s.h}` }} />
            <figcaption className="flex items-center justify-between gap-2 text-sm">
              <span><span className="font-medium">{s.label}</span> <span className="text-muted-foreground">{s.w}×{s.h}</span></span>
              <Button size="sm" variant="outline" render={<a href={`${render(c, id)}&download`} download />} nativeButton={false}><Download className="size-4" /> PNG</Button>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}
