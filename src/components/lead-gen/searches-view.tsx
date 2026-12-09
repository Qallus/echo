"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Copy, Globe, Loader2, MapPin, Pencil, Play, Plus, Radar, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CollectionView, type CollectionAction } from "@/components/collection/collection-view";
import { muted } from "@/components/collection/kit";
import { checkSites, deleteSearch, runSearch, saveSearch } from "@/lib/lead-gen/actions";
import type { Fingerprint, LeadGenSearch } from "@/lib/lead-gen/types";
import { cn } from "@/lib/utils";
import { SearchForm } from "./search-form";

// Lead Gen -> Searches: saved searches on the shared list layout. Run one
// and it searches Google Maps, then reads each new website a few at a time
// (the progress shows here) until every one is checked.

const STATUS: Record<LeadGenSearch["status"], { label: string; tone: string }> = {
  draft: { label: "Not run yet", tone: "bg-muted text-muted-foreground" },
  searching: { label: "Searching", tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  checking: { label: "Reading websites", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  done: { label: "Done", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  error: { label: "Needs attention", tone: "bg-destructive/10 text-destructive" },
};
const where = (s: LeadGenSearch) => [s.city, s.state, s.zip].filter(Boolean).join(", ") + (s.radius_miles ? ` · ${s.radius_miles} mi` : "");
const what = (s: LeadGenSearch) => [...s.terms, ...s.categories, ...s.business_names].join(", ") || (s.urls.length ? `${s.urls.length} websites` : "—");
type Msg = { ok?: string; error?: string };
type Run = { id: string; name: string; phase: "search" | "sites"; checked: number; matched: number; left: number | null };

export function SearchesView({ searches, prints, pageCents, readOnly, startNew }: {
  searches: LeadGenSearch[]; prints: Fingerprint[]; pageCents: number; readOnly: boolean; startNew?: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<LeadGenSearch | "new" | null>(startNew && !readOnly ? "new" : null);
  const [msg, setMsg] = useState<Msg>({});
  const [run, setRun] = useState<Run | null>(null);
  const stop = useRef(false);
  const [pending, start] = useTransition();
  const names = new Map(prints.map((p) => [p.slug, p.name]));

  // Any search left mid-way (the page was closed) picks up its websites again.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || readOnly) return;
    resumed.current = true;
    const left = searches.find((s) => s.status === "checking");
    if (left) void go(left, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on first load
  }, []);

  async function go(s: Pick<LeadGenSearch, "id" | "name">, sitesOnly = false) {
    if (run) return;
    stop.current = false;
    setMsg({});
    let summary = "";
    if (!sitesOnly) {
      setRun({ id: s.id, name: s.name, phase: "search", checked: 0, matched: 0, left: null });
      const r = await runSearch(s.id);
      router.refresh();
      if (r.error) { setRun(null); setMsg({ error: r.error }); return; }
      summary = r.ok ?? "";
      if (!r.pending) { setRun(null); setMsg({ ok: summary }); return; }
    }
    let checked = 0, matched = 0;
    setRun({ id: s.id, name: s.name, phase: "sites", checked, matched, left: null });
    for (let i = 0; i < 400 && !stop.current; i++) {
      const c = await checkSites(s.id);
      if (c.error) { setMsg({ error: c.error }); break; }
      checked += c.checked ?? 0;
      matched += c.matched ?? 0;
      setRun({ id: s.id, name: s.name, phase: "sites", checked, matched, left: c.remaining ?? 0 });
      if (!c.remaining || !c.checked) break;
    }
    setRun(null);
    router.refresh();
    setMsg({ ok: `${summary ? `${summary} ` : ""}Read ${checked} ${checked === 1 ? "website" : "websites"}: ${matched} use software you're looking for.${stop.current ? " Paused; run it again to finish." : ""}` });
  }

  const duplicate = (s: LeadGenSearch) => start(async () => {
    const r = await saveSearch({ ...s, name: `${s.name} (copy)`.slice(0, 120) });
    setMsg(r);
    router.refresh();
  });
  const remove = (rows: LeadGenSearch[]) => {
    if (!confirm(rows.length === 1 ? `Delete "${rows[0].name}"? The businesses it found stay in New Leads.` : `Delete ${rows.length} searches? The businesses they found stay in New Leads.`)) return;
    start(async () => {
      for (const s of rows) { const r = await deleteSearch(s.id); if (r.error) { setMsg(r); return; } }
      setMsg({ ok: rows.length === 1 ? "Search deleted." : `${rows.length} searches deleted.` });
      router.refresh();
    });
  };

  const actions: CollectionAction<LeadGenSearch>[] = readOnly ? [] : [
    { label: "Run", icon: Play, single: true, run: ([s]) => go(s) },
    { label: "Edit", icon: Pencil, single: true, run: ([s]) => setEditing(s) },
    { label: "Duplicate", icon: Copy, single: true, run: ([s]) => duplicate(s) },
    { label: "Delete", icon: Trash2, destructive: true, run: remove },
  ];

  return (
    <div className="space-y-4">
      {run && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-sm">
          <Loader2 className="size-4 animate-spin" />
          <span className="font-medium">{run.name}</span>
          <span className="text-muted-foreground">
            {run.phase === "search" ? "Searching Google Maps…" : `Reading websites: ${run.checked} done${run.left != null ? `, ${run.left} to go` : ""} · ${run.matched} matches so far`}
          </span>
          {run.phase === "sites" && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { stop.current = true; }}>Pause</Button>}
        </div>
      )}
      {(msg.ok || msg.error) && (
        <p className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", msg.error ? "border-destructive/30 bg-destructive/10 text-destructive" : "bg-muted/40")}>
          <span className="flex-1">{msg.error ?? msg.ok}</span>
          {msg.ok && <Link href="/leads/lead-gen/results" className="font-medium underline-offset-4 hover:underline">See New Leads</Link>}
          <button type="button" aria-label="Dismiss" onClick={() => setMsg({})} className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
        </p>
      )}

      <CollectionView<LeadGenSearch>
        items={searches} getId={(s) => s.id} title={(s) => s.name} noun={["search", "searches"]} storageKey="lead-gen-searches" defaultView="list"
        media={() => <span className="flex size-8 items-center justify-center rounded-full bg-muted"><Radar className="size-4" /></span>}
        subtitle={(s) => [what(s), where(s)].filter(Boolean).join(" · ")}
        badge={(s) => <Badge className={cn("border-transparent", STATUS[s.status].tone)}>{run?.id === s.id ? "Running" : STATUS[s.status].label}</Badge>}
        meta={(s) => `${s.matched} of ${s.found} match`}
        searchText={(s) => `${s.name} ${what(s)} ${where(s)} ${s.software.map((x) => names.get(x) ?? x).join(" ")} ${s.notes ?? ""}`}
        filters={[
          { id: "all", label: "All", test: () => true },
          { id: "draft", label: "Not run yet", test: (s) => s.status === "draft" },
          { id: "done", label: "Done", test: (s) => s.status === "done" },
          { id: "error", label: "Needs attention", test: (s) => s.status === "error" },
        ]}
        columns={[
          { id: "name", label: "Search", cell: (s) => <span className="font-medium">{s.name}</span>, sort: (s) => s.name },
          { id: "what", label: "Looking for", cell: (s) => muted(what(s)) },
          { id: "where", label: "Where", cell: (s) => muted(where(s) || null), sort: (s) => where(s) || null },
          { id: "software", label: "Software", cell: (s) => muted(s.software.length ? s.software.map((x) => names.get(x) ?? x).join(", ") : "Any") },
          { id: "found", label: "Found", cell: (s) => s.found, sort: (s) => s.found },
          { id: "matched", label: "Matches", cell: (s) => s.matched, sort: (s) => s.matched },
          { id: "run", label: "Last run", cell: (s) => muted(s.last_run_at ? new Date(s.last_run_at).toLocaleString() : null), sort: (s) => s.last_run_at },
        ]}
        date={(s) => s.last_run_at ?? s.created_at}
        actions={actions}
        preview={(s, close) => (
          <div className="space-y-4 text-sm">
            <Badge className={cn("border-transparent", STATUS[s.status].tone)}>{STATUS[s.status].label}</Badge>
            {s.last_error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-destructive">{s.last_error}</p>}
            <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2">
              <dt className="text-muted-foreground">Search terms</dt><dd>{s.terms.join(", ") || "—"}</dd>
              <dt className="text-muted-foreground">Categories</dt><dd>{s.categories.join(", ") || "—"}</dd>
              <dt className="text-muted-foreground">Businesses</dt><dd>{s.business_names.join(", ") || "—"}</dd>
              <dt className="text-muted-foreground">Websites</dt><dd className="break-all">{s.urls.length ? s.urls.map((u) => <span key={u} className="flex items-center gap-1"><Globe className="size-3" />{u}</span>) : "—"}</dd>
              <dt className="text-muted-foreground">Where</dt><dd className="flex items-center gap-1">{where(s) ? <><MapPin className="size-3" />{where(s)}</> : "—"}</dd>
              <dt className="text-muted-foreground">Software</dt><dd>{s.software.length ? s.software.map((x) => names.get(x) ?? x).join(", ") : "Any we recognize"}</dd>
              <dt className="text-muted-foreground">Filters</dt>
              <dd>{[`${s.pages} page${s.pages > 1 ? "s" : ""} a search`, s.min_rating != null && `${s.min_rating}+ stars`, s.min_reviews != null && `${s.min_reviews}+ reviews`, s.require_website && "has a website"].filter(Boolean).join(" · ")}</dd>
              <dt className="text-muted-foreground">Results</dt><dd>{s.found} found, {s.matched} match</dd>
              {s.notes && <><dt className="text-muted-foreground">Notes</dt><dd className="whitespace-pre-wrap">{s.notes}</dd></>}
            </dl>
            {!readOnly && (
              <div className="flex flex-wrap gap-2">
                <Button disabled={Boolean(run)} onClick={() => { close(); void go(s); }}><Play /> Run now</Button>
                <Button variant="outline" onClick={() => { close(); setEditing(s); }}><Pencil /> Edit</Button>
                <Button variant="outline" nativeButton={false} render={<Link href="/leads/lead-gen/results" />}>See results</Button>
              </div>
            )}
          </div>
        )}
        toolbar={!readOnly && <Button disabled={pending} onClick={() => setEditing("new")}><Plus /> New search</Button>}
        empty="No searches yet. Start one: pick what to look for, where, and which software counts as a match."
      />

      {editing && (
        <SearchForm search={editing === "new" ? undefined : editing} prints={prints} pageCents={pageCents} onClose={() => setEditing(null)}
          onSaved={(id, andRun) => {
            const name = editing === "new" ? "New search" : editing.name;
            setEditing(null);
            router.refresh();
            if (andRun) void go({ id, name });
            else setMsg({ ok: "Search saved." });
          }} />
      )}
    </div>
  );
}
