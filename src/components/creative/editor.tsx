"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Clapperboard, Users, Download, History, Loader2, MonitorSmartphone, RotateCcw, Save, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { chooseVariation } from "@/lib/creative/actions";
import type { CreativeDetail, CreativeVersion, SendData } from "@/lib/creative/data";
import { addCreativeSize, chatEdit, paintArt, renameCreative, saveVersion, setApproved, setCreativeKit, type Art } from "@/lib/creative/editor-actions";
import { applyKit } from "@/lib/creative/kit-look";
import { TEMPLATES, type Layout, type TemplateId } from "@/lib/creative/layout";
import { ALL_SIZES, sizeById } from "@/lib/creative/sizes";
import { Pick } from "@/components/ui/pick";
import { statusLabel, type BrandKit, type Business, type CreativeStatus } from "@/lib/creative/types";
import { AnimatePanel } from "./animate-panel";
import { BulkPanel } from "./bulk-panel";
import { EditorPanel, type ChatLine } from "./editor-panel";
import { PrintGuides, PrintPanel } from "./print-panel";
import { SendPanel } from "./send-panel";
import { cn } from "@/lib/utils";

type Draft = { layout: Layout; art: Art };
const fromVersion = (v: CreativeVersion): Draft => ({ layout: v.layout, art: { path: v.art?.path ?? null, prompt: v.art?.prompt ?? "", provider: v.art?.provider, model: v.art?.model } });
const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const savedUrl = (v: string, size: string, max?: number) => `/api/creative/render?v=${v}&size=${size}${max ? `&max=${max}` : ""}`;

// One design: live preview at every size, edits by hand or by asking, a new
// picture when needed, saved versions to go back to, and Approve.
export function CreativeEditor({ creative, kits, send, businesses }: { creative: CreativeDetail; kits: BrandKit[]; send: SendData; businesses: Business[] }) {
  const router = useRouter();
  const start = creative.versions.find((v) => v.id === creative.current_version_id) ?? creative.versions[0];
  const [base, setBase] = useState<Draft>(() => fromVersion(start));
  const [draft, setDraft] = useState<Draft>(() => fromVersion(start));
  const [size, setSize] = useState(creative.sizes[0]);
  const [preview, setPreview] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [title, setTitle] = useState(creative.title);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [asking, setAsking] = useState(false);
  const [painting, setPainting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [animateOpen, setAnimateOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kitId, setKitId] = useState(creative.brand_kit_id);
  const logo = kits.find((k) => k.id === kitId)?.logo_path ?? creative.logo;
  const dirty = !same(draft, base);
  const approved = creative.status === "approved" || creative.status === "sent";

  // Live preview: redraw the draft at the chosen size a moment after each change.
  const body = useMemo(() => JSON.stringify({ layout: draft.layout, art: draft.art.path, size, max: 1080 }), [draft.layout, draft.art.path, size]);
  const last = useRef<string | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setDrawing(true);
      try {
        const res = await fetch("/api/creative/render", { method: "POST", headers: { "content-type": "application/json" }, body, signal: ctl.signal });
        if (!res.ok) throw new Error("preview");
        const url = URL.createObjectURL(await res.blob());
        if (last.current) URL.revokeObjectURL(last.current);
        last.current = url;
        setPreview(url);
      } catch { /* a newer change took over, or a bad value mid-typing */ }
      if (!ctl.signal.aborted) setDrawing(false);
    }, 350);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [body]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const setLayout = (f: (l: Layout) => Layout) => setDraft((d) => ({ ...d, layout: f(d.layout) }));

  // Another kit: its look goes on the layout now (saved with Save); new
  // pictures follow its imagery rules.
  const changeKit = async (id: string | null) => {
    setError(null);
    const r = await setCreativeKit(creative.id, id);
    if (!r.ok) { setError(r.error); return; }
    setKitId(id);
    const kit = kits.find((k) => k.id === id);
    if (kit) setLayout((l) => applyKit(l, kit));
  };

  const paint = async (prompt: string) => {
    setPainting(true);
    setError(null);
    const r = await paintArt(creative.id, prompt);
    setPainting(false);
    if (!r.ok) { setError(r.error); return false; }
    setDraft((d) => ({ ...d, art: r.data }));
    return true;
  };

  const ask = async (text: string) => {
    setChat((c) => [...c, { who: "you", text }]);
    setAsking(true);
    const r = await chatEdit(creative.id, draft.layout, draft.art.prompt, text);
    setAsking(false);
    if (!r.ok) { setChat((c) => [...c, { who: "ai", text: r.error }]); return; }
    const { art, reply, ...change } = r.data;
    setLayout((l) => ({ ...l, ...change }));
    setChat((c) => [...c, { who: "ai", text: art ? `${reply} Painting a new picture…` : reply }]);
    if (art) {
      setDraft((d) => ({ ...d, art: { ...d.art, prompt: art } }));
      const ok = await paint(art);
      setChat((c) => [...c, { who: "ai", text: ok ? "The new picture is in." : "The picture couldn't be made. Try Paint again." }]);
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    const r = await saveVersion(creative.id, draft);
    setSaving(false);
    if (!r.ok) { setError(r.error); return; }
    setBase(draft);
    router.refresh();
  };

  const approve = async (on: boolean) => {
    setError(null);
    const r = await setApproved(creative.id, on);
    if (!r.ok) setError(r.error);
    router.refresh();
  };

  const rename = async () => {
    if (title.trim() === creative.title || !title.trim()) return setTitle(creative.title);
    const r = await renameCreative(creative.id, title);
    if (!r.ok) setError(r.error);
  };

  const restore = async (v: CreativeVersion) => {
    const r = await chooseVariation(creative.id, v.id);
    if (!r.ok) { setError(r.error); return; }
    const d = fromVersion(v);
    setBase(d);
    setDraft(d);
    setVersionsOpen(false);
    router.refresh();
  };

  const preset = sizeById(size);
  const odd = preset && (preset.w / preset.h >= 2.5 || preset.w / preset.h <= 0.4);
  const sizeTemplate = draft.layout.bySize?.[size]?.template ?? null;
  const setSizeTemplate = (t: TemplateId | null) => setLayout((l) => {
    const bySize = { ...l.bySize };
    if (t) bySize[size] = { template: t }; else delete bySize[size];
    return { ...l, bySize };
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="ghost" render={<Link href="/design" />} nativeButton={false} aria-label="Back to the Library"><ArrowLeft className="size-4" /></Button>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          maxLength={120} aria-label="Design name" className="h-9 max-w-md flex-1 font-semibold" />
        <Badge variant={approved ? "default" : "secondary"}>{statusLabel(creative.status as CreativeStatus)}</Badge>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" render={<Link href={`/design/mockups?d=${creative.id}`} />} nativeButton={false}><MonitorSmartphone className="size-4" /> Mockups</Button>
          {businesses.length > 0 && <Button variant="outline" onClick={() => setBulkOpen(true)}><Users className="size-4" /> Many businesses</Button>}
          <Button variant="outline" onClick={() => setVersionsOpen(true)}><History className="size-4" /> Versions ({creative.versions.length})</Button>
          {approved
            ? <Button variant="outline" onClick={() => approve(false)}><RotateCcw className="size-4" /> Back to draft</Button>
            : <Button variant="outline" onClick={() => approve(true)} disabled={dirty} title={dirty ? "Save first" : undefined}><Check className="size-4" /> Approve</Button>}
          <Button variant="outline" onClick={() => setSendOpen(true)}><Send className="size-4" /> Send</Button>
          <Button onClick={save} disabled={!dirty || saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save</Button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
      {approved && <p className="text-sm text-muted-foreground">{creative.status === "sent" ? "Sent" : "Approved"}. Saving a change puts it back to draft until it&apos;s approved again.</p>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-1">
            {creative.sizes.map((s) => (
              <Button key={s} size="sm" variant={size === s ? "default" : "ghost"} onClick={() => setSize(s)}>{sizeById(s)?.label ?? s}</Button>
            ))}
            <Pick label="Add a size" size="sm" className="ml-1 w-40" value=""
              options={[{ value: "", label: "+ Add a size" }, ...ALL_SIZES.filter((s) => !creative.sizes.includes(s.id)).map((s) => ({ value: s.id, label: s.label, group: s.group }))]}
              onChange={async (id) => {
                if (!id) return;
                const r = await addCreativeSize(creative.id, id);
                if (!r.ok) { setError(r.error); return; }
                setSize(id);
                router.refresh();
              }} />
          </div>
          <div className="relative grid place-items-center rounded-xl border bg-muted/40 p-4">
            <div className="relative w-full" style={{ maxWidth: preset ? `min(100%, calc(70vh * ${preset.w / preset.h}))` : undefined, aspectRatio: preset ? `${preset.w} / ${preset.h}` : "1" }}>
              {preview
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={preview} alt="Preview" className="size-full rounded-md object-contain shadow-sm" />
                : <div className="size-full animate-pulse rounded-md bg-muted" />}
              {preset?.print && preview && <PrintGuides size={preset} />}
              {(drawing || painting) && <Loader2 className="absolute top-2 right-2 size-5 animate-spin text-muted-foreground" />}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            {odd
              ? <span className="text-muted-foreground">Very wide and very tall sizes use their own layout.</span>
              : (
                <span className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-muted-foreground">Template for this size:</span>
                  <Button size="sm" variant={sizeTemplate ? "ghost" : "secondary"} onClick={() => setSizeTemplate(null)}>Same as design</Button>
                  {TEMPLATES.map((t) => (
                    <Button key={t.id} size="sm" variant={sizeTemplate === t.id ? "secondary" : "ghost"} onClick={() => setSizeTemplate(t.id)}>{t.label}</Button>
                  ))}
                </span>
              )}
            {creative.current_version_id && !dirty
              ? (
                <span className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setAnimateOpen(true)}><Clapperboard className="size-4" /> Video</Button>
                  <Button size="sm" variant="outline" render={<a href={`${savedUrl(creative.current_version_id, size)}&download`} download />} nativeButton={false}><Download className="size-4" /> PNG</Button>
                </span>
              )
              : <span className="text-xs text-muted-foreground">{dirty ? "Unsaved changes" : ""}</span>}
          </div>
          {preset?.print && (
            <PrintPanel creativeId={creative.id} size={preset} layout={draft.layout} artPath={draft.art.path}
              versionId={creative.current_version_id} dirty={dirty} />
          )}
        </div>

        <EditorPanel layout={draft.layout} setLayout={setLayout}
          artPrompt={draft.art.prompt} setArtPrompt={(prompt) => setDraft((d) => ({ ...d, art: { ...d.art, prompt } }))}
          hasLogo={!!logo} logoOn={!!draft.layout.logo} setLogoOn={(on) => setLayout((l) => ({ ...l, logo: on ? logo : null }))}
          chat={chat} onAsk={ask} asking={asking} onPaint={() => paint(draft.art.prompt)} painting={painting}
          kits={kits} kitId={kitId} onKit={changeKit} />
      </div>

      {creative.current_version_id && preset && (
        <AnimatePanel open={animateOpen} onOpenChange={setAnimateOpen} imageUrl={savedUrl(creative.current_version_id, size, 1080)}
          size={preset} accent={draft.layout.colors.accent} title={creative.title} />
      )}
      {businesses.length > 0 && <BulkPanel open={bulkOpen} onOpenChange={setBulkOpen} creative={creative} businesses={businesses} dirty={dirty} />}
      <SendPanel open={sendOpen} onOpenChange={setSendOpen} creative={creative} size={size} dirty={dirty} send={send}
        versions={creative.versions} currentVersionId={creative.current_version_id} />

      <Sheet open={versionsOpen} onOpenChange={setVersionsOpen}>
        <SheetContent className="w-full overflow-y-auto p-5 sm:max-w-md">
          <SheetTitle className="pt-4 pr-6">Versions</SheetTitle>
          <p className="text-sm text-muted-foreground">Every save is kept. Restore one to make it the current design.</p>
          <ul className="space-y-3">
            {creative.versions.map((v) => {
              const current = v.id === creative.current_version_id;
              return (
                <li key={v.id} className={cn("flex items-center gap-3 rounded-lg border p-2", current && "border-foreground")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={savedUrl(v.id, creative.sizes[0], 240)} alt="" loading="lazy" className="h-20 w-16 shrink-0 rounded border bg-muted object-cover object-top" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{v.label || "Version"}</p>
                    <p className="text-xs text-muted-foreground">{when(v.created_at)}</p>
                  </div>
                  {current ? <Badge variant="secondary">Current</Badge> : <Button size="sm" variant="outline" onClick={() => restore(v)}>Restore</Button>}
                </li>
              );
            })}
          </ul>
        </SheetContent>
      </Sheet>
    </div>
  );
}
