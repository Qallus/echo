"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink, Plus, ShieldCheck, Trash2, Workflow } from "lucide-react";
import { CollectionView } from "@/components/collection/collection-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createAutomation, deleteAutomation, duplicateAutomation } from "@/lib/automations/actions";
import { STARTERS, type StarterId } from "@/lib/automations/build";
import type { AutomationSummary, PendingApproval } from "@/lib/automations/data";
import { ApprovalsSheet } from "./approvals-sheet";

// The automation list in the shared list layout: start one (blank or a
// starter), preview and open it, copy it, or delete it.

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const STATUS: Record<AutomationSummary["status"], { label: string; variant: "default" | "secondary" | "outline" }> = {
  live: { label: "Live", variant: "default" }, paused: { label: "Paused", variant: "outline" }, draft: { label: "Draft", variant: "secondary" },
};
const statusBadge = (a: AutomationSummary) => a.disabledReason
  ? <Badge variant="destructive" title={`Turned off by Redial: ${a.disabledReason}`}>Turned off by Redial</Badge>
  : <Badge variant={STATUS[a.status].variant}>{STATUS[a.status].label}{a.publishedVersion ? ` · v${a.publishedVersion}` : ""}</Badge>;
const channels = (a: AutomationSummary) => (
  <span className="flex flex-wrap gap-1.5">{a.channels.length ? a.channels.map((c) => <Badge key={c} variant="outline">{c}</Badge>) : <span className="text-xs text-muted-foreground">No messages yet</span>}</span>
);

export function AutomationList({ items, workspaceName, base = "/automations", approvals = [], openApprovals = false }: { items: AutomationSummary[]; workspaceName: string; base?: string; approvals?: PendingApproval[]; openApprovals?: boolean }) {
  const router = useRouter();
  const [showApprovals, setShowApprovals] = useState(openApprovals);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [from, setFrom] = useState<StarterId>("speed_to_lead");
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<AutomationSummary | null>(null);
  const [pending, start] = useTransition();

  const openCreate = () => { setName(""); setError(null); setFrom("speed_to_lead"); setCreating(true); };
  const create = () => start(async () => {
    const r = await createAutomation(name || STARTERS.find((s) => s.id === from)!.title, from);
    if (r.error || !r.id) { setError(r.error ?? "Couldn't create the automation."); return; }
    router.push(`${base}/${r.id}`);
  });
  const copy = (a: AutomationSummary) => start(async () => {
    const r = await duplicateAutomation(a.id);
    if (r.error || !r.id) { setError(r.error ?? "Couldn't copy it."); return; }
    router.push(`${base}/${r.id}`);
  });

  return (
    <div className="space-y-4">
      <CollectionView<AutomationSummary>
        items={items} getId={(a) => a.id} title={(a) => a.name} noun={["automation", "automations"]} storageKey="automations" defaultView="cards"
        empty={`No automations in ${workspaceName} yet. An automation follows up for you: texts, emails, AI calls, waits and CRM updates, started by a trigger like a new lead or a booking. Use New automation to start from a template.`}
        subtitle={(a) => a.description || `Edited ${when(a.updatedAt)}`}
        media={() => <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted"><Workflow className="size-4" /></span>}
        badge={statusBadge}
        meta={channels}
        searchText={(a) => [a.name, a.description, ...a.triggers, ...a.channels].join(" ")}
        filters={[
          { id: "all", label: "All", test: () => true },
          { id: "live", label: "Live", test: (a) => a.status === "live" },
          { id: "paused", label: "Paused", test: (a) => a.status === "paused" },
          { id: "draft", label: "Draft", test: (a) => a.status === "draft" },
          { id: "email", label: "Email", test: (a) => a.channels.includes("Email"), group: "Channel" },
          { id: "sms", label: "SMS", test: (a) => a.channels.includes("SMS"), group: "Channel" },
          { id: "voice", label: "Voice", test: (a) => a.channels.includes("Voice"), group: "Channel" },
          { id: "mine", label: "Mine", test: (a) => a.mine },
        ]}
        date={(a) => a.updatedAt}
        columns={[
          { id: "name", label: "Automation", sort: (a) => a.name.toLowerCase(), cell: (a) => <span className="flex items-center gap-2 font-medium"><Workflow className="size-4 text-muted-foreground" />{a.name}</span> },
          { id: "status", label: "Status", sort: (a) => a.status, cell: statusBadge },
          { id: "trigger", label: "Starts when", sort: (a) => a.triggers[0] ?? "", cell: (a) => <span className="text-muted-foreground">{a.triggers.join(", ") || "No trigger"}</span> },
          { id: "channels", label: "Channels", sort: (a) => a.channels.length, cell: channels },
          { id: "blocks", label: "Blocks", sort: (a) => a.blocks, cell: (a) => <span className="tabular-nums">{a.blocks}</span> },
          { id: "updated", label: "Edited", sort: (a) => a.updatedAt, cell: (a) => <span className="text-muted-foreground">{when(a.updatedAt)}</span> },
        ]}
        toolbar={<>
          <Button variant="outline" onClick={() => setShowApprovals(true)}><ShieldCheck /> Approvals{approvals.length ? <Badge className="ml-1">{approvals.length}</Badge> : null}</Button>
          <Button onClick={openCreate}><Plus /> New automation</Button>
        </>}
        actions={[
          { label: "Open", icon: ExternalLink, single: true, run: ([a]) => router.push(`${base}/${a.id}`) },
          { label: "Duplicate", icon: Copy, single: true, run: ([a]) => copy(a) },
          { label: "Delete", icon: Trash2, destructive: true, run: (rows) => {
            if (rows.length === 1) { setRemoving(rows[0]); return; }
            if (!confirm(`Delete ${rows.length} automations? Their versions are removed for good.`)) return;
            start(async () => {
              for (const a of rows) { const r = await deleteAutomation(a.id); if (r.error) { setError(r.error); break; } }
              router.refresh();
            });
          } },
        ]}
        previewActions={(a) => (
          <>
            <Button size="sm" nativeButton={false} render={<Link href={`${base}/${a.id}`} />}><ExternalLink /> Open in builder</Button>
            <Button size="sm" variant="outline" onClick={() => copy(a)}><Copy /> Duplicate</Button>
            <Button size="sm" variant="outline" onClick={() => setRemoving(a)}><Trash2 /> Delete</Button>
          </>
        )}
        preview={(a) => (
          <div className="space-y-4 text-sm">
            {a.description && <p className="whitespace-pre-wrap text-muted-foreground">{a.description}</p>}
            <dl className="divide-y rounded-xl border px-3">
              {([["Status", a.publishedVersion ? `${STATUS[a.status].label}, version ${a.publishedVersion}` : "Draft, not published yet"], ["Starts when", a.triggers.join(", ") || "No trigger yet"],
                ["Channels", a.channels.join(", ") || "None yet"], ["Blocks", String(a.blocks)], ["Edited", when(a.updatedAt)], ["Made by", a.mine ? "You" : "A teammate"]] as const).map(([k, v]) => (
                <div key={k} className="grid grid-cols-[7rem_1fr] gap-2 py-1.5"><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          </div>
        )}
      />
      {error && !creating && <p className="text-sm text-destructive">{error}</p>}

      <Dialog open={creating} onOpenChange={setCreating}>
        {creating && (
          <DialogContent title="New automation" description={`In ${workspaceName}. Start from a template and change anything, or start blank.`} className="max-w-2xl">
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create(); }}>
              <Input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={STARTERS.find((s) => s.id === from)?.title ?? "New automation"} aria-label="Automation name" />
              <div className="grid max-h-[55dvh] gap-2 overflow-y-auto sm:grid-cols-2" role="radiogroup" aria-label="Start from">
                {STARTERS.map((s) => (
                  <button key={s.id} type="button" role="radio" aria-checked={from === s.id} onClick={() => setFrom(s.id)}
                    className={`rounded-lg border p-3 text-left transition-colors ${from === s.id ? "border-foreground bg-muted/50" : "hover:bg-muted/40"}`}>
                    <span className="block text-sm font-medium">{s.title}</span>
                    {s.channels && <span className="block text-[11px] font-medium text-muted-foreground">{s.channels}</span>}
                    <span className="mt-0.5 block text-xs text-muted-foreground">{s.detail}</span>
                  </button>
                ))}
              </div>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
                <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create and open"}</Button>
              </div>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={Boolean(removing)} onOpenChange={(o) => { if (!o) setRemoving(null); }}>
        {removing && (
          <DialogContent title={`Delete "${removing.name}"?`} description="The automation and its versions are removed for good.">
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRemoving(null)}>Cancel</Button>
              <Button variant="destructive" disabled={pending} onClick={() => start(async () => {
                const r = await deleteAutomation(removing.id);
                setRemoving(null);
                if (r.error) setError(r.error); else router.refresh();
              })}><Trash2 /> Delete</Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
      <ApprovalsSheet open={showApprovals} onOpenChange={setShowApprovals} items={approvals} />
    </div>
  );
}
