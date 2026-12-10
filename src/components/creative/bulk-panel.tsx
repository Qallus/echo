"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Download, Loader2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { MultiCombobox } from "@/components/ui/multi-combobox";
import { Pick } from "@/components/ui/pick";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { bulkDone, copyForBusiness, type BulkMode } from "@/lib/creative/bulk-actions";
import { sizeById } from "@/lib/creative/sizes";
import type { Business } from "@/lib/creative/types";

// One design for many businesses (staff): pick businesses, and each gets its
// own copy of the saved design, filled in for them. No AI, so no picture cost.
// Then download them all as one ZIP.

const MAX = 25;
const AT_ONCE = 3;
type Row = { key: string; name: string; state: "busy" | "done" | "error"; id?: string; error?: string };
const host = (w: string | null) => { try { return w ? new URL(w).hostname.replace(/^www\./, "") : undefined; } catch { return undefined; } };

export function BulkPanel({ open, onOpenChange, creative, businesses, dirty }: {
  open: boolean; onOpenChange: (open: boolean) => void; dirty: boolean;
  creative: { id: string; title: string; sizes: string[]; goal: string }; businesses: Business[];
}) {
  const [mode, setMode] = useState<BulkMode>(creative.goal === "their_business" ? "their_business" : "pitch");
  const [picked, setPicked] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [size, setSize] = useState(creative.sizes[0]);
  const running = rows.some((r) => r.state === "busy");
  const made = rows.filter((r) => r.id).map((r) => r.id!);

  const run = async () => {
    const list = picked.slice(0, MAX).map((key) => ({ key, name: businesses.find((b) => b.key === key)?.name ?? key }));
    setRows(list.map((b) => ({ ...b, state: "busy" })));
    const queue = [...list];
    const worker = async () => {
      for (let b = queue.shift(); b; b = queue.shift()) {
        const key = b.key;
        const r = await copyForBusiness(creative.id, key, mode);
        setRows((rs) => rs.map((x) => (x.key === key ? (r.ok ? { ...x, state: "done", id: r.data.id } : { ...x, state: "error", error: r.error }) : x)));
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    await bulkDone();
    setPicked([]);
  };

  return (
    <ResponsivePanel id="design-bulk" open={open} onOpenChange={onOpenChange} title="Many businesses"
      description="Make a copy of this design for each business you pick, filled in for them. No AI is used, so it costs nothing." bodyClassName="space-y-4">
      {dirty && <p className="text-sm text-muted-foreground">Save your changes first. Copies are made from the saved design.</p>}

      <fieldset disabled={running || dirty} className="space-y-4">
        <div className="space-y-1.5">
          <Label>Each copy is</Label>
          <Pick label="Each copy is" value={mode} onChange={(v) => setMode(v as BulkMode)} options={[
            { value: "their_business", label: "Their ad: their name, brand kit and contact line" },
            { value: "pitch", label: "Redial's pitch, with their name on it" },
          ]} />
          <p className="text-xs text-muted-foreground">
            {mode === "their_business"
              ? `Their brand kit is made from their website the first time (logo and colors). Copies without a website keep this design's colors and no logo.${creative.goal === "their_business" ? "" : " This is Redial's own ad, so only the brand name changes; check the words in each copy."}`
              : "The design stays Redial's. Their name goes on the line under the headline."}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label>Businesses (up to {MAX})</Label>
          <MultiCombobox label="Businesses" value={picked} onChange={(v) => setPicked(v.slice(0, MAX))}
            options={businesses.map((b) => ({ value: b.key, label: b.name, group: b.group, hint: host(b.website) }))}
            placeholder="Search leads, prospects, clients…" empty="No businesses match." />
        </div>
        <Button onClick={run} disabled={!picked.length}>
          {running ? <Loader2 className="size-4 animate-spin" /> : <Users className="size-4" />}
          {running ? "Making copies…" : `Make ${picked.length || ""} cop${picked.length === 1 ? "y" : "ies"}`}
        </Button>
      </fieldset>

      {rows.length > 0 && (
        <ul className="divide-y rounded-lg border text-sm">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center gap-2 px-3 py-2">
              {r.state === "busy" ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                : r.state === "done" ? <Check className="size-4 shrink-0 text-emerald-600" /> : <X className="size-4 shrink-0 text-destructive" />}
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              {r.id && <Link href={`/design/${r.id}`} className="text-xs font-medium underline underline-offset-2">Open</Link>}
              {r.error && <span className="text-xs text-destructive">{r.error}</span>}
            </li>
          ))}
        </ul>
      )}

      {made.length > 0 && !running && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-40 flex-1 space-y-1.5">
            <Label>Size</Label>
            <Pick label="Size" value={size} onChange={setSize} options={creative.sizes.map((s) => ({ value: s, label: sizeById(s)?.label ?? s }))} />
          </div>
          <Button variant="outline" nativeButton={false} render={<a href={`/api/creative/zip?ids=${made.join(",")}&size=${size}`} download />}>
            <Download className="size-4" /> Download all ({made.length}) as ZIP
          </Button>
        </div>
      )}
    </ResponsivePanel>
  );
}
