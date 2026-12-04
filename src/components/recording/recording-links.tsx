"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Link2, Loader2, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MultiCombobox, type ComboOption } from "@/components/ui/multi-combobox";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { createClient } from "@/lib/supabase/client";
import { linkKey, loadLinkTargets, loadRecordingLinks, setRecordingLinks, toOptions, typeLabel, type Linked } from "@/lib/recorder/links";

// Under the recording's header: its type (picked when saved) and what it's
// linked to, as chips that open the contact, deal, plan or doc. "Link" edits them.
export function RecordingLinks({ recordingId }: { recordingId: string }) {
  const [type, setType] = useState<string | null>(null);
  const [links, setLinks] = useState<Linked[]>([]);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let live = true;
    const supabase = createClient();
    void Promise.all([
      supabase.from("recordings").select("summary_template").eq("id", recordingId).maybeSingle(),
      loadRecordingLinks(supabase, recordingId),
    ]).then(([rec, l]) => {
      if (!live) return;
      setType(rec.data?.summary_template ? typeLabel(rec.data.summary_template) : null);
      setLinks(l);
    });
    return () => { live = false; };
  }, [recordingId]);

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-2 text-xs sm:px-4">
      {type && <span className="flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 font-medium text-primary"><Tag className="size-3" /> {type}</span>}
      {links.map((l) => (
        <Link key={linkKey(l)} href={l.href} title={`${l.kind}: ${l.label}`}
          className="max-w-56 truncate rounded-md border px-2 py-1 font-medium hover:bg-muted">
          <span className="text-muted-foreground">{l.kind}: </span>{l.label}
        </Link>
      ))}
      <Button variant="ghost" size="xs" onClick={() => setEditing(true)} className="text-muted-foreground">
        <Link2 /> {links.length ? "Edit links" : "Link to…"}
      </Button>
      {editing && <EditLinks recordingId={recordingId} current={links} onClose={() => setEditing(false)} onSaved={setLinks} />}
    </div>
  );
}

function EditLinks({ recordingId, current, onClose, onSaved }: { recordingId: string; current: Linked[]; onClose: () => void; onSaved: (l: Linked[]) => void }) {
  const [options, setOptions] = useState<ComboOption[] | null>(null);
  const [value, setValue] = useState(current.map(linkKey));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let live = true;
    loadLinkTargets(createClient()).then((t) => { if (live) setOptions(toOptions(t)); }).catch(() => { if (live) setOptions([]); });
    return () => { live = false; };
  }, []);

  const save = async () => {
    setSaving(true);
    setError(undefined);
    const supabase = createClient();
    try {
      await setRecordingLinks(supabase, recordingId, value);
      onSaved(await loadRecordingLinks(supabase, recordingId));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the links.");
      setSaving(false);
    }
  };

  return (
    <ResponsivePanel open onOpenChange={(o) => { if (!o) onClose(); }} id="recording-links" defaultWidth={460}
      title="Link this recording" description="Contacts, leads, clients, prospects, pipeline deals, plans and docs."
      footer={<Button size="lg" className="w-full" disabled={saving || options === null} onClick={() => void save()}>{saving ? <><Loader2 className="animate-spin" /> Saving…</> : "Save links"}</Button>}>
      <div className="space-y-3 pb-2">
        <MultiCombobox label="Link to" options={options ?? []} value={value} onChange={setValue} autoFocus
          placeholder={options === null ? "Loading…" : "Search…"} empty={options?.length === 0 ? "Nothing to link to yet." : "Nothing matches."} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </ResponsivePanel>
  );
}
