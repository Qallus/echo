"use client";

import { useEffect, useState } from "react";
import { Check, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { findContacts } from "@/lib/automations/actions";
import type { ContactHit } from "@/lib/automations/data";
import { cn } from "@/lib/utils";

// Search the workspace's contacts and leads by name, email or phone.
// Single pick (Test) or several (People → Add).

export function ContactSearch({ automationId, selected, onToggle, multiple = false }: {
  automationId: string; selected: ContactHit[]; onToggle: (c: ContactHit) => void; multiple?: boolean;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ContactHit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      setLoading(true);
      const r = await findContacts(automationId, q);
      if (!live) return;
      setLoading(false);
      setError(r.error ?? null);
      setHits(r.hits ?? []);
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [automationId, q]);

  const picked = new Set(selected.map((s) => s.id));
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search contacts and leads" className="pl-8" aria-label="Search contacts and leads" />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="max-h-64 overflow-y-auto rounded-lg border" role="listbox" aria-multiselectable={multiple}>
        {!loading && hits.length === 0 && <p className="p-3 text-sm text-muted-foreground">{q ? "No one matches." : "No contacts yet."}</p>}
        {hits.map((h) => {
          const on = picked.has(h.id);
          return (
            <button key={h.id} type="button" role="option" aria-selected={on} onClick={() => onToggle(h)}
              className={cn("flex w-full items-center gap-2 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted", on && "bg-primary/5")}>
              <span className={cn("flex size-4 shrink-0 items-center justify-center border", multiple ? "rounded" : "rounded-full", on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>
                {on && <Check className="size-3" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{h.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{h.detail}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
