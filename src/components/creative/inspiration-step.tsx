"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, FileText, ImagePlus, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { STYLES } from "@/lib/creative/layout";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useDesignFolder } from "./scope-context";

export type Upload = { id: string; name: string; path: string | null; preview: string | null; state: "busy" | "done" | "error"; error?: string };

const MAX = 6;
const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml,application/pdf";
const PDF_MAX = 10 * 1024 * 1024;

// Pictures are redrawn as a JPEG (longest side 1600px) in the browser: small to
// send, and an SVG drawn this way can't carry scripts. PDFs go up as they are.
export async function prepare(file: File): Promise<{ blob: Blob; ext: "jpg" | "pdf"; type: string }> {
  if (file.type === "application/pdf") {
    if (file.size > PDF_MAX) throw new Error("PDFs can be up to 10 MB.");
    return { blob: file, ext: "pdf", type: "application/pdf" };
  }
  if (!ACCEPT.split(",").includes(file.type)) throw new Error("Use a PNG, JPG, WebP, GIF, SVG or PDF.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1200, h = img.naturalHeight || 1200;
    const scale = Math.min(1, 1600 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser can't read that picture.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
    if (!blob) throw new Error("That picture couldn't be read.");
    return { blob, ext: "jpg", type: "image/jpeg" };
  } catch (e) {
    throw e instanceof Error && e.message.includes("PDF") ? e : new Error("That picture couldn't be read.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Step 3: screenshots, ads you like or a brand PDF, plus an optional style.
// The AI looks at them for layout, mood and colors (never their words or logos).
export function InspirationStep({ uploads, setUploads, style, setStyle, onBack, onNext }: {
  uploads: Upload[]; setUploads: (f: (u: Upload[]) => Upload[]) => void;
  style: string | null; setStyle: (s: string | null) => void; onBack: () => void; onNext: () => void;
}) {
  const folder = useDesignFolder();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const busy = uploads.some((u) => u.state === "busy");

  const add = (list: File[]) => {
    setNote(null);
    const room = MAX - uploads.length;
    if (list.length > room) setNote(`Up to ${MAX} files. ${room > 0 ? `Added the first ${room}.` : ""}`);
    for (const file of list.slice(0, Math.max(0, room))) {
      const id = crypto.randomUUID();
      const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
      setUploads((u) => [...u, { id, name: file.name || "Pasted picture", path: null, preview, state: "busy" }]);
      (async () => {
        const { blob, ext, type } = await prepare(file);
        const path = `${folder}/inspiration/${id}.${ext}`;
        const { error } = await createClient().storage.from("creatives").upload(path, blob, { contentType: type, upsert: false });
        if (error) throw new Error(error.message);
        return path;
      })().then(
        (path) => setUploads((u) => u.map((x) => (x.id === id ? { ...x, path, state: "done" } : x))),
        (e: unknown) => setUploads((u) => u.map((x) => (x.id === id ? { ...x, state: "error", error: e instanceof Error ? e.message : "Upload failed." } : x))),
      );
    }
  };

  const remove = (u: Upload) => {
    setUploads((all) => all.filter((x) => x.id !== u.id));
    if (u.preview) URL.revokeObjectURL(u.preview);
    if (u.path) void createClient().storage.from("creatives").remove([u.path]);
  };

  return (
    <section className="space-y-6" onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add(f); } }}>
      <div className="space-y-2">
        <h2 className="font-semibold">Inspiration <span className="font-normal text-muted-foreground">(optional)</span></h2>
        <p className="text-sm text-muted-foreground">Add screenshots of ads you like, their current flyer or a brand guide PDF. The AI copies the look (layout, mood, colors), never their words or logos.</p>
        <button type="button" onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); add([...e.dataTransfer.files]); }}
          className={cn("flex w-full flex-col items-center gap-1 rounded-xl border border-dashed p-6 text-sm transition-colors", over ? "border-foreground bg-muted" : "hover:bg-muted/60")}>
          <ImagePlus className="size-6 text-muted-foreground" />
          <span className="font-medium">Drop files, paste a screenshot, or click to choose</span>
          <span className="text-xs text-muted-foreground">PNG, JPG, WebP, GIF, SVG or PDF · up to {MAX}</span>
        </button>
        <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
        {uploads.length > 0 && (
          <ul className="flex flex-wrap gap-3">
            {uploads.map((u) => (
              <li key={u.id} className="relative w-28 space-y-1">
                <div className="relative grid h-28 place-items-center overflow-hidden rounded-lg border bg-muted">
                  {u.preview
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={u.preview} alt="" className={cn("size-full object-cover", u.state === "busy" && "opacity-50")} />
                    : <FileText className="size-8 text-muted-foreground" />}
                  {u.state === "busy" && <Loader2 className="absolute size-5 animate-spin" />}
                </div>
                <p className={cn("truncate text-xs", u.state === "error" ? "text-destructive" : "text-muted-foreground")} title={u.error ?? u.name}>{u.state === "error" ? u.error : u.name}</p>
                <button type="button" aria-label={`Remove ${u.name}`} onClick={() => remove(u)}
                  className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full border bg-background shadow-sm hover:bg-muted">
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h2 className="font-semibold">Style <span className="font-normal text-muted-foreground">(optional)</span></h2>
        <div className="flex flex-wrap gap-2">
          {STYLES.map((s) => (
            <Button key={s} size="sm" variant={style === s ? "default" : "outline"} onClick={() => setStyle(style === s ? null : s)}>{s}</Button>
          ))}
        </div>
      </div>

      <div className="flex justify-between">
        <Button variant="outline" onClick={onBack}><ArrowLeft className="size-4" /> Back</Button>
        <Button onClick={onNext} disabled={busy}>{busy ? <><Loader2 className="size-4 animate-spin" /> Uploading…</> : <>Next <ArrowRight className="size-4" /></>}</Button>
      </div>
    </section>
  );
}
