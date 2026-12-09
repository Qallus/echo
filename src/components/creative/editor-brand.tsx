"use client";

import { CheckCircle2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pick } from "@/components/ui/pick";
import { brandCheck, kitLook, type BrandIssue } from "@/lib/creative/kit-look";
import type { Colors, Layout } from "@/lib/creative/layout";
import type { BrandKit } from "@/lib/creative/types";

const COLOR_NAME: Record<keyof Colors, string> = { accent: "Brand color", accentFg: "Button text", bg: "Panel", fg: "Panel text" };
const SHAPES = [{ id: "pill", label: "Pill" }, { id: "rounded", label: "Rounded" }, { id: "square", label: "Square" }] as const;

function describe(i: BrandIssue): string {
  switch (i.kind) {
    case "color": return `${COLOR_NAME[i.key]} ${i.value.toUpperCase()} isn't a brand color`;
    case "font": return "Not using the brand fonts";
    case "button": return `Buttons should be ${i.want}`;
    case "caps": return "Headlines should be in capitals";
    case "logo": return "Not using the kit's logo";
  }
}

function fix(l: Layout, i: BrandIssue, kit: BrandKit): Layout {
  const look = kitLook(kit);
  switch (i.kind) {
    case "color": return { ...l, colors: { ...l.colors, [i.key]: i.nearest } };
    case "font": return { ...l, font: look.font };
    case "button": return { ...l, style: { ...l.style, button: i.want as "pill" | "rounded" | "square" } };
    case "caps": return { ...l, style: { ...l.style, uppercase: true } };
    case "logo": return { ...l, logo: look.logo };
  }
}

// The editor's Brand section: which kit the design follows, what's off-brand
// (with a one-click fix), and the button shape and capitals.
export function EditorBrand({ kits, kitId, onKit, layout, setLayout }: {
  kits: BrandKit[]; kitId: string | null; onKit: (id: string | null) => void;
  layout: Layout; setLayout: (f: (l: Layout) => Layout) => void;
}) {
  const kit = kits.find((k) => k.id === kitId) ?? null;
  const issues = kit ? brandCheck(layout, kit) : [];
  const shape = layout.style?.button ?? "pill";
  const options = [{ value: "", label: "No brand kit" }, ...kits.map((k) => ({ value: k.id, label: k.is_default ? `${k.name} (house style)` : k.name }))];

  return (
    <div className="space-y-3">
      <Pick label="Brand kit" value={kitId ?? ""} options={options} onChange={(v) => onKit(v || null)} />
      {kit && (issues.length
        ? (
          <div className="space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5">
            <ul className="space-y-1.5 text-sm">
              {issues.map((i, n) => (
                <li key={n} className="flex items-center gap-2">
                  {i.kind === "color" && <span className="size-4 shrink-0 rounded border" style={{ background: i.value }} />}
                  <span className="min-w-0 flex-1">{describe(i)}</span>
                  <Button size="sm" variant="ghost" className="h-7 shrink-0 gap-1.5" onClick={() => setLayout((l) => fix(l, i, kit))}>
                    {i.kind === "color" && <span className="size-3.5 rounded-sm border" style={{ background: i.nearest }} />}
                    {i.kind === "color" ? "Snap" : "Fix"}
                  </Button>
                </li>
              ))}
            </ul>
            {issues.length > 1 && (
              <Button size="sm" variant="outline" className="w-full" onClick={() => setLayout((l) => issues.reduce((acc, i) => fix(acc, i, kit), l))}>
                <Wand2 className="size-4" /> Fix all
              </Button>
            )}
          </div>
        )
        : <p className="flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" /> On brand</p>)}
      <div className="flex flex-col gap-2">
        <span className="text-xs text-muted-foreground">Button shape</span>
        <div className="grid grid-cols-3 gap-1.5">
          {SHAPES.map((s) => (
            <Button key={s.id} size="sm" variant={shape === s.id ? "default" : "outline"} onClick={() => setLayout((l) => ({ ...l, style: { ...l.style, button: s.id } }))}>{s.label}</Button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!!layout.style?.uppercase} onChange={(e) => setLayout((l) => ({ ...l, style: { ...l.style, uppercase: e.target.checked } }))} className="size-4 accent-foreground" />
          Headline in capitals
        </label>
      </div>
    </div>
  );
}
