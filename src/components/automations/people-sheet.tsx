"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { ChevronDown, Loader2, RefreshCw, UserPlus, Users } from "lucide-react";
import { ContactSearch } from "@/components/automations/contact-search";
import { STEP_ICON } from "@/components/automations/test-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { addPeople, loadPeople, removePerson } from "@/lib/automations/actions";
import type { ContactHit, EnrolledPerson } from "@/lib/automations/data";
import { cn } from "@/lib/utils";

// Who is in the live automation, where each person is, and what happened to
// them. Add people by hand when it starts with "Added by hand".

type Filter = "all" | EnrolledPerson["status"];
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" }, { id: "active", label: "In progress" }, { id: "done", label: "Finished" }, { id: "exited", label: "Removed" }, { id: "failed", label: "Failed" },
];
const STATUS: Record<EnrolledPerson["status"], { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
  active: { label: "In progress", variant: "default" }, done: { label: "Finished", variant: "secondary" },
  exited: { label: "Removed", variant: "outline" }, failed: { label: "Failed", variant: "destructive" },
};
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function PeopleSheet({ open, onOpenChange, automationId, live, manual, onSelect }: {
  open: boolean; onOpenChange: (o: boolean) => void; automationId: string; live: boolean; manual: boolean; onSelect: (node: string) => void;
}) {
  const [people, setPeople] = useState<EnrolledPerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<ContactHit[]>([]);
  const [pending, start] = useTransition();

  const refresh = useCallback(() => start(async () => {
    const r = await loadPeople(automationId);
    setError(r.error ?? null);
    setPeople(r.people ?? []);
  }), [automationId]);
  useEffect(() => { if (open) refresh(); }, [open, refresh]);

  const add = () => start(async () => {
    const r = await addPeople(automationId, picked.map((p) => p.id));
    if (r.error) { setError(r.error); return; }
    const skipped = picked.length - (r.added ?? 0);
    setNotice(`Added ${r.added} ${r.added === 1 ? "person" : "people"}.${skipped ? ` ${skipped} already in it were left as they are.` : ""}`);
    setPicked([]);
    setAdding(false);
    const fresh = await loadPeople(automationId);
    setPeople(fresh.people ?? []);
  });

  const remove = (id: string) => start(async () => {
    const r = await removePerson(automationId, id);
    setConfirm(null);
    if (r.error) { setError(r.error); return; }
    const fresh = await loadPeople(automationId);
    setPeople(fresh.people ?? []);
  });

  const count = (f: Filter) => (people ?? []).filter((p) => f === "all" || p.status === f).length;
  const shown = (people ?? []).filter((p) => filter === "all" || p.status === filter);
  const canAdd = live && manual;

  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange} id="automation-people" defaultWidth={560}
      title={<span className="flex items-center gap-2"><Users className="size-4" /> People</span>}
      description="Everyone who has entered the live automation, where they are now, and each step that ran for them."
      actions={<Button variant="ghost" size="icon-sm" onClick={refresh} disabled={pending} aria-label="Refresh"><RefreshCw className={cn(pending && "animate-spin")} /></Button>}>
      <div className="space-y-4">
        {canAdd ? (
          adding ? (
            <div className="space-y-2 rounded-xl border p-3">
              <p className="text-sm font-medium">Add people</p>
              <ContactSearch automationId={automationId} multiple selected={picked} onToggle={(c) => setPicked((cur) => (cur.some((p) => p.id === c.id) ? cur.filter((p) => p.id !== c.id) : [...cur, c]))} />
              <div className="flex gap-2">
                <Button size="sm" onClick={add} disabled={pending || !picked.length}>{pending ? <Loader2 className="animate-spin" /> : <UserPlus />} Add {picked.length || ""}</Button>
                <Button size="sm" variant="ghost" onClick={() => { setAdding(false); setPicked([]); }}>Cancel</Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" size="sm" onClick={() => { setAdding(true); setNotice(null); }}><UserPlus /> Add people</Button>
          )
        ) : (
          <p className="text-xs text-muted-foreground">{!live ? "People enter once the automation is published and live." : "To add people by hand, start the automation with the “Added by hand” trigger."}</p>
        )}
        {notice && <p className="rounded-md bg-muted px-3 py-2 text-sm">{notice}</p>}
        {error && <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter people">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
              className={cn("rounded-full border px-2.5 py-1 text-xs", filter === f.id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
              {f.label} <span className="tabular-nums opacity-70">{count(f.id)}</span>
            </button>
          ))}
        </div>

        {people === null ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</p>
          : shown.length === 0 ? <p className="text-sm text-muted-foreground">{people.length ? "No one here." : "No one has entered yet."}</p>
          : (
            <ul className="space-y-2">
              {shown.map((p) => {
                const expanded = openRow === p.id;
                return (
                  <li key={p.id} className="rounded-xl border">
                    <button type="button" onClick={() => setOpenRow(expanded ? null : p.id)} aria-expanded={expanded} className="flex w-full items-start gap-2 p-3 text-left">
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2"><span className="truncate font-medium">{p.name}</span><Badge variant={STATUS[p.status].variant}>{STATUS[p.status].label}</Badge></span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {p.status === "active" ? `At ${p.nodeLabel ?? "the start"}${p.wakeAt ? ` · next step ${when(p.wakeAt)}` : ""}` : (p.exitReason ?? "").replace(/\.$/, "")}
                          {` · entered ${when(p.enteredAt)}${p.source === "manual" ? " (added by hand)" : ""}`}
                        </span>
                      </span>
                      <ChevronDown className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-180")} />
                    </button>
                    {expanded && (
                      <div className="space-y-2 border-t px-3 py-2">
                        {p.steps.length === 0 ? <p className="text-sm text-muted-foreground">No steps yet.</p> : (
                          <ol className="space-y-1">
                            {p.steps.map((s, i) => {
                              const icon = STEP_ICON[s.status as keyof typeof STEP_ICON] ?? STEP_ICON.done;
                              return (
                                <li key={i}>
                                  <button type="button" onClick={() => onSelect(s.node)} className="flex w-full items-start gap-2 rounded-md px-1 py-1 text-left text-sm hover:bg-muted">
                                    <icon.icon className={cn("mt-0.5 size-4 shrink-0", icon.className)} aria-label={icon.label} />
                                    <span className="min-w-0 flex-1"><span className="font-medium">{s.label}</span>{s.detail && <span className="text-muted-foreground"> · {s.detail}</span>}</span>
                                    <span className="shrink-0 text-xs text-muted-foreground">{when(s.at)}</span>
                                  </button>
                                </li>
                              );
                            })}
                          </ol>
                        )}
                        {p.status === "active" && (confirm === p.id ? (
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span>Take {p.name} out of this automation? Nothing more is sent to them.</span>
                            <Button size="sm" variant="destructive" onClick={() => remove(p.id)} disabled={pending}>Remove</Button>
                            <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Keep</Button>
                          </div>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => setConfirm(p.id)}>Remove from automation</Button>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
      </div>
    </ResponsivePanel>
  );
}
