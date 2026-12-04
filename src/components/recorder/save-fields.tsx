"use client";

import { useEffect, useState } from "react";
import { CircleCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { MultiCombobox, type ComboOption } from "@/components/ui/multi-combobox";
import { createClient } from "@/lib/supabase/client";
import { loadLinkTargets, RECORDING_TYPES, templateFor, toOptions, type RecordingType } from "@/lib/recorder/links";
import type { Workspace } from "@/lib/types";
import { cn } from "@/lib/utils";
import { WorkspacePicker } from "./workspace-picker";

// The choices made when saving a recording or an upload: where it goes,
// its title, its type (which summary it gets) and what it's linked to.

export type SaveChoice = { workspaceId: string | null; title: string; type: RecordingType; links: string[] };

export const choiceDetails = (c: SaveChoice, personal: boolean) => ({
  summaryTemplate: personal ? null : templateFor(c.type),
  links: c.links,
});

export function SaveFields({ workspaces, value, onChange, showTitle = true }: {
  workspaces: Workspace[]; value: SaveChoice; onChange: (c: SaveChoice) => void; showTitle?: boolean;
}) {
  const set = (patch: Partial<SaveChoice>) => onChange({ ...value, ...patch });
  const ws = workspaces.find((w) => w.id === value.workspaceId);
  const [options, setOptions] = useState<ComboOption[] | null>(null);

  useEffect(() => {
    let live = true;
    loadLinkTargets(createClient()).then((t) => { if (live) setOptions(toOptions(t)); }).catch(() => { if (live) setOptions([]); });
    return () => { live = false; };
  }, []);

  return (
    <div className="space-y-5">
      <WorkspacePicker workspaces={workspaces} value={value.workspaceId} onChange={(id) => set({ workspaceId: id })} />

      {showTitle && (
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Title</span>
          <Input value={value.title} onChange={(e) => set({ title: e.target.value })} maxLength={300} className="h-11 text-base md:text-sm" />
        </label>
      )}

      {ws && !ws.isPersonal && (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Recording type</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {RECORDING_TYPES.map((t) => (
              <button key={t.id} type="button" aria-pressed={value.type === t.id} onClick={() => set({ type: t.id })}
                className={cn("relative flex min-h-16 flex-col items-start rounded-lg border p-3 pr-9 text-left transition-colors hover:bg-muted/50",
                  value.type === t.id && "border-primary bg-primary/5 ring-1 ring-primary")}>
                {value.type === t.id && <CircleCheck className="absolute top-3 right-3 size-4" />}
                <span className="text-sm font-medium">{t.label}</span>
                <span className="text-xs text-muted-foreground">{t.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="space-y-1.5">
        <span className="text-sm font-medium">Link to <span className="font-normal text-muted-foreground">(optional)</span></span>
        <MultiCombobox label="Link to" options={options ?? []} value={value.links} onChange={(links) => set({ links })}
          placeholder={options === null ? "Loading…" : "Contacts, leads, clients, deals, plans, docs…"}
          empty={options?.length === 0 ? "Nothing to link to yet." : "Nothing matches."} />
      </div>
    </div>
  );
}
