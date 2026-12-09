"use client";

import Link from "next/link";
import { CircleDot, FileStack, ImageIcon, Plus, Sparkles } from "lucide-react";
import { CollectionView, type CollectionFilter } from "@/components/collection/collection-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CREATIVE_SOURCES, CREATIVE_STATUSES, CREATIVE_TYPES, sourceLabel, statusLabel, typeLabel, type Creative } from "@/lib/creative/types";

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
      media={(c) => c.cover
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={c.cover} alt="" className="size-full object-cover" />
        : <span className="grid size-full place-items-center bg-muted text-muted-foreground"><FileStack className="size-5" /></span>}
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
      toolbar={<Button size="sm" render={<Link href="/design/new" />} nativeButton={false}><Plus className="size-4" /> New design</Button>}
    />
  );
}
