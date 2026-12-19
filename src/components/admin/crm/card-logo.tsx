"use client";

import { useRef, useState } from "react";
import { Crop } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LogoBox } from "@/lib/crm/scan-card";

// The logo on a scanned business card: crop it out of the card photo into a
// small logo image (the same 160px transparent square the logo field makes),
// either from the box the AI found or one the person draws.

const SIZE = 160;
const MAX = 40000;

/** Crops `box` (fractions of the photo) out of a card photo into a logo data URL. */
export async function cropLogo(photo: string, box: LogoBox): Promise<string | null> {
  try {
    const img = await load(photo);
    // A little room around the mark so its edges aren't clipped.
    const pad = 0.15;
    const bx = Math.max(0, box.x - box.width * pad), by = Math.max(0, box.y - box.height * pad);
    const bw = Math.min(1 - bx, box.width * (1 + pad * 2)), bh = Math.min(1 - by, box.height * (1 + pad * 2));
    const sx = bx * img.naturalWidth, sy = by * img.naturalHeight, sw = bw * img.naturalWidth, sh = bh * img.naturalHeight;
    if (sw < 4 || sh < 4) return null;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    const scale = Math.min(SIZE / sw, SIZE / sh);
    const w = sw * scale, h = sh * scale;
    canvas.getContext("2d")!.drawImage(img, sx, sy, sw, sh, (SIZE - w) / 2, (SIZE - h) / 2, w, h);
    for (const q of [0.9, 0.75, 0.6]) {
      const url = canvas.toDataURL("image/webp", q);
      if (url.length <= MAX && url.startsWith("data:image/webp;base64,")) return url;
    }
    return null;
  } catch {
    return null;
  }
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Draw a box over the card photo with a finger or the mouse (drag inside the
// box to move it), then use it as the logo.
export function LogoCropper({ photo, initial, onUse, onCancel }: { photo: string; initial?: LogoBox | null; onUse: (logo: string) => void; onCancel: () => void }) {
  const area = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<LogoBox>(initial ?? { x: 0.05, y: 0.08, width: 0.3, height: 0.3 });
  const drag = useRef<{ mode: "draw" | "move"; startX: number; startY: number; from: LogoBox } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const at = (e: React.PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const inside = (p: { x: number; y: number }) => p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height;

  const down = (e: React.PointerEvent) => {
    const p = at(e);
    area.current!.setPointerCapture(e.pointerId);
    drag.current = { mode: inside(p) ? "move" : "draw", startX: p.x, startY: p.y, from: box };
    if (!inside(p)) setBox({ x: p.x, y: p.y, width: 0, height: 0 });
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = at(e);
    if (d.mode === "move") {
      const x = Math.min(1 - d.from.width, Math.max(0, d.from.x + p.x - d.startX));
      const y = Math.min(1 - d.from.height, Math.max(0, d.from.y + p.y - d.startY));
      setBox({ ...d.from, x, y });
    } else {
      setBox({ x: Math.min(p.x, d.startX), y: Math.min(p.y, d.startY), width: Math.abs(p.x - d.startX), height: Math.abs(p.y - d.startY) });
    }
  };
  const up = () => { drag.current = null; };

  const use = async () => {
    if (box.width < 0.02 || box.height < 0.02) { setError("Draw a box around the logo first."); return; }
    setBusy(true);
    const logo = await cropLogo(photo, box);
    setBusy(false);
    if (logo) onUse(logo); else setError("That area couldn't be used. Try drawing the box again.");
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Drag a box around the logo. Drag inside the box to move it.</p>
      <div ref={area} className="relative w-full cursor-crosshair touch-none overflow-hidden rounded-lg border select-none"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL */}
        <img src={photo} alt="The business card" draggable={false} className="block w-full" />
        <span aria-hidden className="pointer-events-none absolute border-2 border-sky-500 bg-sky-400/15 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]"
          style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%` }} />
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="button" size="sm" disabled={busy} onClick={() => void use()}><Crop /> {busy ? "Cropping…" : "Use as logo"}</Button>
      </div>
    </div>
  );
}
