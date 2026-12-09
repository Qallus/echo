"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ExternalLink, FileDown, Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checkPrint } from "@/lib/creative/editor-actions";
import type { Layout } from "@/lib/creative/layout";
import type { PrintIssue } from "@/lib/creative/print";
import { ctrlpUrl, type SizePreset } from "@/lib/creative/sizes";

/** Trim line and safe zone drawn over the preview of a print size. */
export function PrintGuides({ size }: { size: SizePreset }) {
  const p = size.print;
  if (!p) return null;
  const pct = (inches: number, of: number) => `${(inches / of) * 100}%`;
  const fw = p.inW + 2 * p.bleed, fh = p.inH + 2 * p.bleed;
  const box = (d: number) => ({ left: pct(d, fw), right: pct(d, fw), top: pct(d, fh), bottom: pct(d, fh) });
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div className="absolute border border-dashed border-red-500/80" style={box(p.bleed)} />
      <div className="absolute border border-dashed border-sky-500/80" style={box(p.bleed + p.safe)} />
    </div>
  );
}

// Below the preview on a print size: what to check before ordering, the
// print PDF (saved version) and the Ctrl+P product to order it as.
export function PrintPanel({ creativeId, size, layout, artPath, versionId, dirty }: {
  creativeId: string; size: SizePreset; layout: Layout; artPath: string | null; versionId: string | null; dirty: boolean;
}) {
  const [issues, setIssues] = useState<PrintIssue[] | null>(null);
  const [marks, setMarks] = useState(true);
  const p = size.print;
  const body = JSON.stringify(layout);

  useEffect(() => {
    if (!p) return;
    let live = true;
    const t = setTimeout(async () => {
      const r = await checkPrint(creativeId, JSON.parse(body) as Layout, artPath, size.id);
      if (live) setIssues(r.ok ? r.data : []);
    }, 600);
    return () => { live = false; clearTimeout(t); };
  }, [creativeId, body, artPath, size.id, p]);

  if (!p) return null;
  const pdf = versionId ? `/api/creative/print?v=${versionId}&size=${size.id}${marks ? "&marks" : ""}` : null;
  return (
    <div className="space-y-3 rounded-xl border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-medium">{p.productName} · {p.inW}×{p.inH} in</span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block w-4 border-t border-dashed border-red-500" /> Trim</span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block w-4 border-t border-dashed border-sky-500" /> Keep words inside</span>
        <span className="text-xs text-muted-foreground">{p.bleed} in bleed · {p.dpi} DPI</span>
      </div>
      {issues === null
        ? <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Checking for print…</p>
        : issues.length
          ? (
            <ul className="space-y-1.5">
              {issues.map((i, n) => (
                <li key={n} className="flex gap-2">
                  {i.level === "warn" ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" /> : <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                  <span>{i.text}</span>
                </li>
              ))}
            </ul>
          )
          : <p className="text-muted-foreground">Ready to print.</p>}
      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} className="size-4 accent-foreground" />
          Crop marks
        </label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {pdf && !dirty
            ? <Button variant="outline" render={<a href={pdf} download />} nativeButton={false}><FileDown className="size-4" /> Print PDF</Button>
            : <Button variant="outline" disabled title="Save first"><FileDown className="size-4" /> Print PDF (save first)</Button>}
          <Button variant="outline" render={<a href={ctrlpUrl(size) ?? "#"} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>
            <ExternalLink className="size-4" /> Order at Ctrl+P
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Download the print PDF, then upload it on Ctrl+P&apos;s {p.productName} page. Prices come from Ctrl+P.</p>
      </div>
    </div>
  );
}
