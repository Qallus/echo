import "server-only";
import { cleanWebsite, fetchPublic, getPage } from "@/lib/lead-gen/site";
import type { Colors } from "./layout";

// Reads a business's look from its website: name, logo, colors and the facts
// an ad can use (phone, address). Uses the page's structured data
// (schema.org), meta tags, icons and the colors in its CSS. Public addresses
// only (fetchPublic checks every hop).

export type SiteBrand = {
  website: string;
  name: string | null;
  description: string | null;
  phone: string | null;
  address: string | null;
  logoUrl: string | null;
  colors: string[];
};

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1] ?? null;
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

function meta(html: string, key: string): string | null {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    if ((attr(tag, "property") ?? attr(tag, "name") ?? "").toLowerCase() === key) return attr(tag, "content");
  }
  return null;
}

type Ld = Record<string, unknown>;
function jsonLd(html: string): Ld[] {
  const out: Ld[] = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (v: unknown) => {
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object") {
          const o = v as Ld;
          if (o["@graph"]) walk(o["@graph"]);
          out.push(o);
        }
      };
      walk(JSON.parse(m[1]));
    } catch { /* bad JSON-LD is common */ }
  }
  return out;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const urlOf = (v: unknown): string | null => str(v) ?? (v && typeof v === "object" ? str((v as Ld).url) ?? str((v as Ld).contentUrl) : null);

function addressOf(v: unknown): string | null {
  if (typeof v === "string") return v.trim() || null;
  if (!v || typeof v !== "object") return null;
  const a = v as Ld;
  return [a.streetAddress, a.addressLocality, a.addressRegion].map(str).filter(Boolean).join(", ") || null;
}

// Saturated colors from the page's CSS, most used first. Greys, near-white
// and near-black are skipped (they're text and backgrounds, not the brand).
function cssColors(css: string): string[] {
  const counts = new Map<string, number>();
  for (const m of css.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    let h = m[1].toLowerCase();
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max - min < 40 || max < 40 || min > 225) continue;
    counts.set(`#${h}`, (counts.get(`#${h}`) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c).slice(0, 6);
}

export async function brandFromSite(raw: string): Promise<SiteBrand | null> {
  const website = cleanWebsite(raw);
  if (!website) return null;
  const page = await getPage(website);
  if ("error" in page) return null;
  const { html, url } = page;
  const abs = (u: string | null) => { if (!u) return null; try { return new URL(decode(u), url).toString(); } catch { return null; } };

  const ld = jsonLd(html);
  const biz = ld.find((o) => /Organization|LocalBusiness|Restaurant|Store|Service|Business|Corporation/i.test(String(o["@type"] ?? ""))) ?? {};

  // Logo: structured data, then an <img> that says "logo", then icons.
  let logo = abs(urlOf(biz.logo));
  if (!logo) {
    for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
      const tag = m[0];
      if (/logo/i.test(`${attr(tag, "class")} ${attr(tag, "id")} ${attr(tag, "alt")} ${attr(tag, "src")}`)) {
        logo = abs(attr(tag, "src") ?? attr(tag, "data-src"));
        if (logo && !logo.startsWith("data:")) break;
        logo = null;
      }
    }
  }
  if (!logo) {
    const icons = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((t) => /icon/i.test(attr(t, "rel") ?? ""));
    const best = icons.find((t) => /apple-touch-icon/i.test(attr(t, "rel") ?? "")) ?? icons.find((t) => /\.(png|svg)(\?|$)/i.test(attr(t, "href") ?? ""));
    logo = best ? abs(attr(best, "href")) : null;
  }

  // Colors: theme-color first, then the page's CSS and its first stylesheet.
  let css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n") + [...html.matchAll(/style\s*=\s*"([^"]*)"/gi)].map((m) => m[1]).join(";");
  const sheet = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => /stylesheet/i.test(attr(t, "rel") ?? ""));
  const sheetUrl = sheet ? abs(attr(sheet, "href")) : null;
  if (sheetUrl) {
    const r = await fetchPublic(sheetUrl, { accept: "text/css", type: /css|text|^$/i, maxBytes: 600 * 1024 });
    if (!("error" in r)) css += `\n${new TextDecoder().decode(r.bytes)}`;
  }
  const theme = meta(html, "theme-color");
  const colors = [...new Set([...(theme && /^#[0-9a-f]{6}$/i.test(theme) ? [theme.toLowerCase()] : []), ...cssColors(css)])].slice(0, 6);

  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  const name = str(biz.name) ?? meta(html, "og:site_name") ?? (title ? decode(title).split(/\s[|\-–—•]\s/)[0] : null);
  return {
    website: url,
    name: name ? decode(name).slice(0, 120) : null,
    description: (str(biz.description) ?? meta(html, "og:description") ?? meta(html, "description"))?.slice(0, 500) ?? null,
    phone: str(biz.telephone),
    address: addressOf(biz.address),
    logoUrl: logo,
    colors,
  };
}

/** Downloads a logo (PNG, JPG, WebP, GIF or SVG; icons in .ico can't be drawn). */
export async function fetchLogo(url: string): Promise<{ bytes: Buffer; mime: string; ext: string } | null> {
  const r = await fetchPublic(url, { accept: "image/png,image/svg+xml,image/webp,image/jpeg,image/*;q=0.8", type: /^image\/(png|jpe?g|webp|gif|svg\+xml)/i, maxBytes: 3 * 1024 * 1024 });
  if ("error" in r || !r.bytes.length) return null;
  const mime = r.type.split(";")[0].trim().toLowerCase();
  const ext = mime.includes("svg") ? "svg" : mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : mime.includes("gif") ? "gif" : "jpg";
  if (ext === "svg" && /<script|on\w+\s*=|javascript:/i.test(r.bytes.toString("utf8"))) return null;
  return { bytes: r.bytes, mime, ext };
}

// ---- Colors ---------------------------------------------------------------

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c: number[]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** A full palette from one or two brand colors. */
export function paletteFrom(colors: string[]): Colors | null {
  const accent = colors.find((c) => /^#[0-9a-f]{6}$/i.test(c));
  if (!accent) return null;
  return {
    accent,
    accentFg: luminance(accent) > 0.45 ? "#1f1a17" : "#ffffff",
    bg: mix(accent, "#ffffff", 0.86),
    fg: mix(accent, "#000000", 0.78),
  };
}
