"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { BlockBadge } from "@/components/automations/block-icon";
import { Input } from "@/components/ui/input";
import { BLOCKS, BLOCK_TYPES, CHANNELS, fitsScope, isRunning, type BlockType, type Channel } from "@/lib/automations/blocks";
import { cn } from "@/lib/utils";

// The left panel: every block, grouped by channel, searchable and filterable
// (All · Email · SMS · Voice …). Drag one onto the canvas, or click to add it
// below the selected block. "Soon" marks blocks whose sending isn't built yet.

export const DRAG_TYPE = "application/x-automation-block";
const FILTERS: (Channel | "all")[] = ["all", "trigger", "email", "sms", "voice", "crm", "calendar", "ai", "logic", "team", "data"];

/**
 * `phone`: a phone call automation (it started with Incoming call or Outbound
 * call answered), which is built only from the Phone call blocks. Other
 * automations show their two triggers so one can be started.
 */
export function BlockLibrary({ staff, phone = false, onAdd }: { staff: boolean; phone?: boolean; onAdd: (type: BlockType) => void }) {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<Channel | "all">("all");
  const term = q.trim().toLowerCase();
  const kindFits = (t: BlockType) => (phone ? Boolean(BLOCKS[t].callForm) : BLOCKS[t].channel !== "call");
  const fits = (t: BlockType) => fitsScope(t, staff ? "staff" : "workspace") && kindFits(t) && (only === "all" || BLOCKS[t].channel === only)
    && (!term || `${BLOCKS[t].label} ${BLOCKS[t].description} ${BLOCKS[t].channel}`.toLowerCase().includes(term));
  const groups = CHANNELS.map((c) => ({ ...c, types: BLOCK_TYPES.filter((t) => BLOCKS[t].channel === c.id && fits(t)) })).filter((g) => g.types.length);
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b p-3">
        <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Block library</p>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search blocks" className="h-8 pl-8 text-sm" aria-label="Search blocks" />
        </div>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Show blocks for">
          {(phone ? (["all", "trigger", "call"] as const) : FILTERS).map((f) => (
            <button key={f} type="button" role="radio" aria-checked={only === f} onClick={() => setOnly(f)}
              className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", only === f ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>
              {f === "all" ? "All" : CHANNELS.find((c) => c.id === f)!.label}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {groups.map((g) => (
          <div key={g.id} className="space-y-1.5">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{g.title}</p>
            {g.types.map((t) => (
              <button key={t} type="button" draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, t); e.dataTransfer.effectAllowed = "move"; }}
                onClick={() => onAdd(t)} title={BLOCKS[t].description}
                className="flex w-full cursor-grab items-center gap-2.5 rounded-lg border bg-card p-2 text-left transition-colors hover:bg-muted/60 active:cursor-grabbing">
                <BlockBadge type={t} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium">{BLOCKS[t].label}</span>
                    {!isRunning(t) && <span className="shrink-0 rounded bg-muted px-1 text-[9px] font-semibold tracking-wide text-muted-foreground uppercase">Soon</span>}
                  </span>
                  <span className="block truncate text-[11px] text-muted-foreground">{BLOCKS[t].description}</span>
                </span>
              </button>
            ))}
          </div>
        ))}
        {!groups.length && <p className="text-sm text-muted-foreground">No blocks match.</p>}
      </div>
    </div>
  );
}
