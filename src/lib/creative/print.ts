import "server-only";
import PDFDocument from "pdfkit";
import SVGtoPDF from "svg-to-pdfkit";
import satori from "satori";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createElement } from "react";
import { creativeFonts, kitFonts } from "./fonts";
import { forSize, type Layout } from "./layout";
import { CreativeImage } from "./render";
import { printInset, type SizePreset } from "./sizes";

// Print-ready PDFs for Ctrl+P. Satori draws the design as SVG at the full
// size with bleed (words and logo as vector outlines, the picture embedded),
// and pdfkit puts it on a page of the real size with TrimBox and BleedBox
// set, plus crop marks if asked. No browser, no paid service.

const PATH = /^(?:redial|ws\/[0-9a-f-]{36})\/[\w./-]+$/;
const PT = 72; // points per inch
const SLUG = 0.375; // room around the bleed for crop marks (in)

/** Width and height of a PNG, JPEG or WebP from its bytes. */
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return { w: v.getUint32(16), h: v.getUint32(20) };
  if (b.length > 30 && b[0] === 0x52 && b[8] === 0x57) { // RIFF....WEBP
    const kind = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (kind === "VP8X") return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    if (kind === "VP8 ") return { w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
    if (kind === "VP8L") { const n = v.getUint32(21, true); return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: v.getUint16(i + 7), h: v.getUint16(i + 5) };
      i += 2 + v.getUint16(i + 2);
    }
  }
  return null;
}

export type Loaded = { layout: Layout; art: string | null; artSize: { w: number; h: number } | null; logo: string | null; fonts: { heading: string | null; body: string | null }; fontEntries: { name: string; data: Buffer; weight: 400 | 700 | 900; style: "normal" }[] };

/** The files a design needs, read with the user's client (RLS). */
export async function loadDesign(db: SupabaseClient, raw: Layout, artPath: string | null, sizeId: string): Promise<Loaded> {
  const read = async (path: string | null | undefined) => {
    if (!path || !PATH.test(path)) return null;
    const { data } = await db.storage.from("creatives").download(path);
    return data ? { bytes: new Uint8Array(await data.arrayBuffer()), type: data.type || "image/png" } : null;
  };
  const url = (f: { bytes: Uint8Array; type: string } | null) => (f ? `data:${f.type};base64,${Buffer.from(f.bytes).toString("base64")}` : null);
  const layout = forSize(raw, sizeId);
  const [art, logo, kit] = await Promise.all([read(artPath), read(layout.logo), kitFonts(db, [layout.font?.heading, layout.font?.body])]);
  return {
    layout, art: url(art), artSize: art ? imageSize(art.bytes) : null, logo: url(logo),
    fonts: { heading: kit.family.get(layout.font?.heading ?? "") ?? null, body: kit.family.get(layout.font?.body ?? "") ?? null },
    fontEntries: [...(await creativeFonts()), ...kit.entries],
  };
}

/** The print file for one print size. */
export async function printPdf(d: Loaded, size: SizePreset, opts: { marks?: boolean; title?: string } = {}): Promise<Buffer> {
  const p = size.print;
  if (!p) throw new Error("Not a print size.");
  const svg = await satori(
    createElement(CreativeImage, { layout: d.layout, art: d.art, logo: d.logo, fonts: d.fonts, w: size.w, h: size.h, inset: printInset(size) }),
    { width: size.w, height: size.h, fonts: d.fontEntries.map((f) => ({ ...f, data: f.data as unknown as ArrayBuffer })) },
  );

  const fullW = (p.inW + 2 * p.bleed) * PT, fullH = (p.inH + 2 * p.bleed) * PT;
  const slug = opts.marks ? SLUG * PT : 0;
  const doc = new PDFDocument({ size: [fullW + 2 * slug, fullH + 2 * slug], margin: 0, autoFirstPage: true, info: { Title: opts.title ?? "Design", Creator: "Redial Design" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((ok) => doc.on("end", () => ok(Buffer.concat(chunks))));

  SVGtoPDF(doc, svg, slug, slug, { width: fullW, height: fullH, preserveAspectRatio: "none" });

  // Boxes in PDF space (origin bottom-left): the bleed edge and the trim line.
  const b = p.bleed * PT;
  const page = doc.page as unknown as { dictionary: { data: Record<string, unknown> } };
  page.dictionary.data.BleedBox = [slug, slug, slug + fullW, slug + fullH];
  page.dictionary.data.TrimBox = [slug + b, slug + b, slug + fullW - b, slug + fullH - b];

  if (opts.marks) {
    // Crop marks at the trim corners, kept outside the bleed.
    const x0 = slug + b, x1 = slug + fullW - b, y0 = slug + b, y1 = slug + fullH - b;
    const gap = b + 3, len = slug - 4;
    doc.save().lineWidth(0.25).strokeColor("#000000");
    for (const x of [x0, x1]) for (const y of [y0, y1]) {
      const sx = x === x0 ? -1 : 1, sy = y === y0 ? -1 : 1;
      doc.moveTo(x + sx * gap, y).lineTo(x + sx * (gap + len), y).stroke();
      doc.moveTo(x, y + sy * gap).lineTo(x, y + sy * (gap + len)).stroke();
    }
    doc.restore();
  }
  doc.end();
  return done;
}

export type PrintIssue = { level: "warn" | "info"; text: string };

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/** Checks before ordering: picture sharpness at the printed size, small
 *  type on cards, contrast for signs read from a distance. */
export function printChecks(layout: Layout, artSize: { w: number; h: number } | null, size: SizePreset): PrintIssue[] {
  const p = size.print;
  if (!p) return [];
  const out: PrintIssue[] = [];
  const fullW = p.inW + 2 * p.bleed, fullH = p.inH + 2 * p.bleed;
  if (artSize) {
    // At worst the picture covers the whole piece, cropped to fill: its DPI is the smaller ratio.
    const dpi = Math.round(Math.min(artSize.w / fullW, artSize.h / fullH));
    const need = p.dpi >= 300 ? 250 : p.dpi >= 150 ? 100 : 40;
    if (dpi < need) out.push({ level: "warn", text: `The picture is about ${dpi} DPI at this size (${need}+ looks sharp). It may print soft; a simpler background or a smaller size helps.` });
  }
  const trimShort = Math.min(p.inW, p.inH);
  if (trimShort <= 3) {
    const subPt = (trimShort * 72) * 0.046; // subhead is ~4.6% of the short side
    if (layout.text.subhead && subPt < 6.5) out.push({ level: "warn", text: `Small words come out about ${subPt.toFixed(1)} pt on this card. Keep the subhead short or leave it empty.` });
    if (layout.text.footer && subPt * 0.8 < 6) out.push({ level: "info", text: "The footer is very small on a card. Check it's readable on the proof." });
  }
  if (p.dpi <= 150) {
    const c1 = contrast(layout.colors.fg, layout.colors.bg), c2 = contrast(layout.colors.accentFg, layout.colors.accent);
    if (Math.min(c1, c2) < 4.5) out.push({ level: "warn", text: "Low contrast for a sign read from across the street. Use darker text on light colors, or the reverse." });
  }
  if (p.note) out.push({ level: "info", text: p.note });
  return out;
}
