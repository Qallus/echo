"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { deleteFingerprint, saveFingerprint, setFingerprintActive } from "@/lib/lead-gen/actions";
import { FINGERPRINT_CATEGORIES, type Fingerprint } from "@/lib/lead-gen/types";
import { cn } from "@/lib/utils";

// Lead Gen -> Software: what each tool leaves on a customer's website (its
// domain in a script, an iframe or a booking link). Turn tools on or off,
// fix their traces, or add a new one.

export function SoftwareLibrary({ prints, counts, readOnly }: { prints: Fingerprint[]; counts: Record<string, number>; readOnly: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Fingerprint | "new" | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const act = (p: Promise<{ ok?: string; error?: string }>) => start(async () => { const r = await p; setMsg(r); if (!r.error) router.refresh(); });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Each tool leaves a trace on the websites that use it: its domain in a script, a booking iframe or a link. Lead Gen reads a business&apos;s
          homepage and its booking pages and looks for these. Turn off what you don&apos;t sell against.
        </p>
        {!readOnly && <Button onClick={() => setEditing("new")}><Plus /> Add software</Button>}
      </div>
      {(msg.ok || msg.error) && (
        <p className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", msg.error ? "border-destructive/30 bg-destructive/10 text-destructive" : "bg-muted/40")}>
          <span className="flex-1">{msg.error ?? msg.ok}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setMsg({})}><X className="size-4" /></button>
        </p>
      )}

      {FINGERPRINT_CATEGORIES.map((c) => {
        const items = prints.filter((p) => p.category === c.id);
        if (!items.length) return null;
        return (
          <section key={c.id} className="space-y-2">
            <h2 className="text-sm font-medium">{c.label}</h2>
            <ul className="divide-y rounded-xl border">
              {items.map((p) => (
                <li key={p.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", !p.active && "opacity-60")}>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {p.name}
                      {counts[p.slug] ? <Badge className="border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">{counts[p.slug]} found</Badge> : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">Looks for: {p.patterns.join(", ")}</p>
                  </div>
                  {!readOnly && (
                    <div className="flex items-center gap-1">
                      <Switch checked={p.active} disabled={pending} aria-label={`${p.name} on`} onCheckedChange={(v) => act(setFingerprintActive(p.id, v))} />
                      <Button size="icon" variant="ghost" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}><Pencil /></Button>
                      {!p.built_in && <Button size="icon" variant="ghost" aria-label={`Delete ${p.name}`} disabled={pending}
                        onClick={() => confirm(`Delete ${p.name}?`) && act(deleteFingerprint(p.id))}><Trash2 /></Button>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {editing && <FingerprintPanel p={editing === "new" ? undefined : editing} onClose={() => setEditing(null)}
        onSaved={(m) => { setEditing(null); setMsg({ ok: m }); router.refresh(); }} />}
    </div>
  );
}

function FingerprintPanel({ p, onClose, onSaved }: { p?: Fingerprint; onClose: () => void; onSaved: (m: string) => void }) {
  const [name, setName] = useState(p?.name ?? "");
  const [category, setCategory] = useState<string>(p?.category ?? "booking");
  const [patterns, setPatterns] = useState((p?.patterns ?? []).join("\n"));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const r = await saveFingerprint({ id: p?.id, name, category, patterns: patterns.split(/[\n,]/).join(",") });
    if (r.error) setError(r.error); else onSaved(r.ok ?? "Saved.");
  });
  return (
    <ResponsivePanel open onOpenChange={(o) => !o && onClose()} id="lead-gen-software" defaultWidth={480} title={p ? `Edit ${p.name}` : "Add software"}
      description="What to look for in a website's code. A domain (calendly.com) is usually enough."
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={save}>{pending ? "Saving…" : "Save"}</Button></div>}>
      <div className="space-y-4">
        {error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <div className="space-y-1.5"><Label htmlFor="fp-name">Name</Label><Input id="fp-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tripleseat" /></div>
        <div className="space-y-1.5">
          <Label htmlFor="fp-cat">Kind</Label>
          <select id="fp-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
            {FINGERPRINT_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fp-pat">Traces, one per line</Label>
          <Textarea id="fp-pat" rows={5} value={patterns} onChange={(e) => setPatterns(e.target.value)} placeholder={"tripleseat.com\nleads.tripleseat"} />
          <p className="text-xs text-muted-foreground">Matched anywhere in the page&apos;s code, ignoring capitals. Find them by opening a customer&apos;s site, right-click → View page source, and searching for the tool&apos;s name.</p>
        </div>
      </div>
    </ResponsivePanel>
  );
}
