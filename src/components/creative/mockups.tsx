"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, Download, Flag, Frame, GalleryHorizontal, Image as ImageIcon, Laptop, Loader2, Monitor, Paintbrush, PanelTop, RectangleVertical, Save, Signpost, Smartphone, Tablet, Tv } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MultiCombobox } from "@/components/ui/multi-combobox";
import { Textarea } from "@/components/ui/textarea";
import type { MockupAsset, MockupDesign } from "@/lib/creative/data";
import { paintScene, saveMockup } from "@/lib/creative/mockup-actions";
import { BACKGROUNDS, CANVASES, FRAMES, SCENE_IDEAS, canvasById, mockupQuery, type BackgroundId, type CanvasId, type FrameId, type MockupSpec } from "@/lib/creative/mockup-options";
import { cn } from "@/lib/utils";

const FRAME_ICON: Record<FrameId, typeof Smartphone> = {
  phone: Smartphone, phones: GalleryHorizontal, laptop: Laptop, desktop: Monitor, tablet: Tablet, tv: Tv, poster: Frame,
  yard: Signpost, aframe: RectangleVertical, banner: Flag, retract: PanelTop, cards: CreditCard, framed: ImageIcon,
};
const DIGITAL = FRAMES.filter((f) => !("print" in f));
const PRINT = FRAMES.filter((f) => "print" in f);
const CHECKER = "repeating-conic-gradient(#d4d4d8 0% 25%, #ffffff 0% 50%) 50% / 12px 12px";
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

// Mockups: put a design on phones, screens or a framed poster, on a studio
// backdrop or a painted scene. Frames are free; a scene is one AI image.
export function Mockups({ designs, assets, initial }: { designs: MockupDesign[]; assets: MockupAsset[]; initial: string | null }) {
  const router = useRouter();
  const [creativeId, setCreativeId] = useState<string | null>(initial && designs.some((d) => d.id === initial) ? initial : designs[0]?.id ?? null);
  const [frame, setFrame] = useState<FrameId>("phone");
  const [bg, setBg] = useState<BackgroundId>("plum");
  const [canvas, setCanvas] = useState<CanvasId>("wide");
  const [scene, setScene] = useState<string | null>(null);
  const [ui, setUi] = useState(true);
  const [ideas, setIdeas] = useState("");
  const [painting, setPainting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  if (!designs.length) {
    return <p className="rounded-xl border p-6 text-sm text-muted-foreground">No designs to show yet. Make one in New Design and pick a variation, then come back here.</p>;
  }

  const scenes = assets.filter((a) => a.role === "scene");
  const saved = assets.filter((a) => a.role === "mockup" && a.creativeId === creativeId);
  const sceneOk = bg !== "scene" || !!scene;
  const spec: MockupSpec | null = creativeId && sceneOk ? { creativeId, frame, bg, canvas, scene: bg === "scene" ? scene : null, ui } : null;
  const src = spec ? `/api/creative/mockup?${mockupQuery(spec, 1400)}` : null;
  const c = canvasById(canvas)!;
  const phoneFrame = frame === "phone" || frame === "phones";

  const paint = async () => {
    if (!creativeId) return;
    setPainting(true);
    setNote(null);
    const r = await paintScene(creativeId, ideas, canvas);
    setPainting(false);
    if (!r.ok) { setNote({ ok: false, text: r.error }); return; }
    setScene(r.data.path);
    router.refresh();
  };

  const save = async () => {
    if (!spec) return;
    setSaving(true);
    setNote(null);
    const r = await saveMockup(spec);
    setSaving(false);
    setNote(r.ok ? { ok: true, text: "Saved to the design." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
      <div className="space-y-5">
        <Group title="Design">
          <MultiCombobox label="Design" placeholder="Search your designs…"
            options={designs.map((d) => ({ value: d.id, label: d.title }))}
            value={creativeId ? [creativeId] : []} onChange={(v) => setCreativeId(v.at(-1) ?? creativeId)} />
        </Group>

        <Group title="Show it on">
          {[{ title: "Screens", list: DIGITAL }, { title: "Print", list: PRINT }].map((g) => (
            <div key={g.title} className="space-y-1.5">
              <p className="text-xs text-muted-foreground">{g.title}</p>
              <div className="grid grid-cols-2 gap-2">
                {g.list.map((f) => {
                  const Icon = FRAME_ICON[f.id];
                  return (
                    <button key={f.id} type="button" title={f.hint} onClick={() => setFrame(f.id)}
                      className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors", frame === f.id ? "border-foreground bg-muted" : "hover:bg-muted/60")}>
                      <Icon className="size-4 shrink-0" /> {f.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {phoneFrame && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={ui} onChange={(e) => setUi(e.target.checked)} className="size-4 accent-foreground" />
              Show the story bar (name, progress, reply box)
            </label>
          )}
        </Group>

        <Group title="Background">
          <div className="flex flex-wrap gap-2">
            {BACKGROUNDS.map((b) => (
              <button key={b.id} type="button" onClick={() => setBg(b.id)} title={b.label}
                className={cn("flex items-center gap-2 rounded-lg border px-2 py-1.5 text-sm", bg === b.id ? "border-foreground bg-muted" : "hover:bg-muted/60")}>
                <span className="size-5 rounded-full border" style={{ background: b.id === "clear" ? CHECKER : b.css || (b.id === "brand" ? "conic-gradient(#d92264, #7b3fc4, #f2a33a, #d92264)" : "linear-gradient(135deg, #94a3b8, #475569)") }} />
                {b.label}
              </button>
            ))}
          </div>
          {bg === "scene" && (
            <div className="space-y-2 rounded-lg border p-3">
              {scenes.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {scenes.map((s) => (
                    <button key={s.id} type="button" onClick={() => setScene(s.path)} title={String(s.meta.prompt ?? "")}
                      className={cn("h-14 w-20 overflow-hidden rounded-md border-2", scene === s.path ? "border-foreground" : "border-transparent")}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {s.url && <img src={s.url} alt="" className="size-full object-cover" />}
                    </button>
                  ))}
                </div>
              )}
              <Textarea rows={3} value={ideas} onChange={(e) => setIdeas(e.target.value)} maxLength={600} placeholder="Describe a new scene, e.g. a marble desk by a sunny window" />
              <div className="flex flex-col items-start">
                {SCENE_IDEAS.map((s) => <Button key={s} size="sm" variant="ghost" className="h-auto py-1 text-left text-xs whitespace-normal" onClick={() => setIdeas(s)}>{s.split(",")[0]}</Button>)}
              </div>
              <Button variant="outline" className="w-full" onClick={paint} disabled={painting || ideas.trim().length < 5}>
                {painting ? <><Loader2 className="size-4 animate-spin" /> Painting the scene…</> : <><Paintbrush className="size-4" /> Paint this scene</>}
              </Button>
              <p className="text-xs text-muted-foreground">A scene is one AI image (about 20–60 seconds) and is kept for every design to reuse.</p>
            </div>
          )}
        </Group>

        <Group title="Canvas">
          <div className="flex flex-wrap gap-2">
            {CANVASES.map((cv) => <Button key={cv.id} size="sm" variant={canvas === cv.id ? "default" : "outline"} onClick={() => setCanvas(cv.id)}>{cv.label}</Button>)}
          </div>
        </Group>
      </div>

      <div className="min-w-0 space-y-3">
        <div className="relative grid place-items-center rounded-xl border p-3" style={{ background: CHECKER }}>
          <div className="relative w-full" style={{ maxWidth: `min(100%, calc(72vh * ${c.w / c.h}))`, aspectRatio: `${c.w} / ${c.h}` }}>
            {src
              // eslint-disable-next-line @next/next/no-img-element
              ? <img key={src} src={src} alt="Mockup preview" onLoad={() => setLoaded(src)} className="size-full rounded-md object-contain" />
              : <div className="grid size-full place-items-center rounded-md bg-muted text-sm text-muted-foreground">Pick or paint a scene</div>}
            {src && loaded !== src && <Loader2 className="absolute top-2 right-2 size-5 animate-spin text-muted-foreground" />}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {spec
            ? <Button variant="outline" render={<a href={`/api/creative/mockup?${mockupQuery(spec)}&download`} download />} nativeButton={false}><Download className="size-4" /> Download PNG</Button>
            : <Button variant="outline" disabled><Download className="size-4" /> Download PNG</Button>}
          <Button onClick={save} disabled={!spec || saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save to design</Button>
          {note && <p role={note.ok ? "status" : "alert"} className={cn("text-sm", note.ok ? "text-muted-foreground" : "text-destructive")}>{note.text}</p>}
        </div>

        {saved.length > 0 && (
          <section className="space-y-2 pt-2">
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Saved mockups of this design</h3>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {saved.map((m) => (
                <li key={m.id} className="space-y-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {m.url && <img src={m.url} alt="" loading="lazy" className="aspect-video w-full rounded-lg border bg-muted object-contain" />}
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{FRAMES.find((f) => f.id === m.meta.frame)?.label ?? "Mockup"} · {when(m.createdAt)}</span>
                    {m.url && <a className="underline" href={m.url} download target="_blank" rel="noreferrer">PNG</a>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
