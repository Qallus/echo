import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { privateAddress } from "@/lib/flows/http";
import type { Evidence, Fingerprint, SiteStatus } from "./types";

// Reads a business's website and finds the software it uses. A booking widget,
// an events platform or a scheduling link leaves a trace in the page: a
// script or iframe from its domain, a link to its booking page, a class name.
// Reads the homepage and up to three of its own booking-looking pages
// (book, reserve, events, appointments, private dining…), 8 seconds and
// 1.5 MB each. Only public addresses: every hop is checked, so a site can't
// point us at a private network. Also picks up a contact email (mailto:).

const TIMEOUT_MS = 8000;
const MAX_BYTES = 1.5 * 1024 * 1024;
const MAX_HOPS = 4;
const UA = "Mozilla/5.0 (compatible; RedialLeadGen/1.0; +https://redial.si)";
const BOOKING_WORDS = /(book|reserv|event|appointment|schedule|private[-_ ]?dining|party|parties|wedding|venue|rental|tour|class|contact)/i;

export type SiteCheck = { status: SiteStatus; software: string[]; evidence: Evidence[]; email: string | null; finalUrl: string | null };

/** A website as a clean https/http URL, or null. */
export function cleanWebsite(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null;
    u.hash = "";
    return u.toString().slice(0, 500);
  } catch {
    return null;
  }
}

async function allowed(url: URL): Promise<boolean> {
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return false;
  if (url.port && !["80", "443"].includes(url.port)) return false;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
  try {
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !privateAddress(a.address));
  } catch {
    return false;
  }
}

type Page = { url: string; html: string } | { error: "blocked" | "unreachable" };
export type Fetched = { url: string; bytes: Buffer; type: string } | { error: "blocked" | "unreachable" };

/** Fetches a public URL safely: every redirect hop is checked against private
 *  addresses, with a timeout and a size cap. Used for pages and for images
 *  (Design reads a business's logo). */
export async function fetchPublic(start: string, opts: { accept: string; type: RegExp; maxBytes?: number }): Promise<Fetched> {
  const max = opts.maxBytes ?? MAX_BYTES;
  let url: URL;
  try { url = new URL(start); } catch { return { error: "unreachable" }; }
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (!(await allowed(url))) return { error: "blocked" };
    let res: Response;
    try {
      res = await fetch(url, { redirect: "manual", headers: { "user-agent": UA, accept: opts.accept }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      return { error: "unreachable" };
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!loc) return { error: "unreachable" };
      try { url = new URL(loc, url); } catch { return { error: "unreachable" }; }
      continue;
    }
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !opts.type.test(type)) {
      await res.body?.cancel().catch(() => {});
      return { error: "unreachable" };
    }
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (reader && size < max) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.length;
      }
    } catch { /* keep what arrived */ }
    await reader?.cancel().catch(() => {});
    return { url: url.toString(), bytes: Buffer.concat(chunks).subarray(0, max), type };
  }
  return { error: "unreachable" };
}

export async function getPage(start: string): Promise<Page> {
  const r = await fetchPublic(start, { accept: "text/html,application/xhtml+xml", type: /html|xml|text|^$/i });
  if ("error" in r) return r;
  return { url: r.url, html: new TextDecoder().decode(r.bytes) };
}

// Every URL-ish attribute value in the page (src, href, action, data-*).
function attributes(html: string): string[] {
  const out: string[] = [];
  const re = /\b(?:src|href|action|data-[a-z0-9-]+)\s*=\s*["']([^"']{3,600})["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < 5000) out.push(m[1]);
  return out;
}

function detect(html: string, page: string, prints: Fingerprint[], found: Map<string, Evidence>) {
  const lower = html.toLowerCase();
  const attrs = attributes(html);
  for (const f of prints) {
    if (found.has(f.slug)) continue;
    for (const p of f.patterns) {
      const pat = p.toLowerCase();
      if (!pat || !lower.includes(pat)) continue;
      const attr = attrs.find((a) => a.toLowerCase().includes(pat));
      let match = attr;
      if (!match) {
        const i = lower.indexOf(pat);
        match = html.slice(Math.max(0, i - 40), i + pat.length + 40).replace(/\s+/g, " ").trim();
      }
      found.set(f.slug, { slug: f.slug, page, match: match.slice(0, 200) });
      break;
    }
  }
}

function firstEmail(html: string): string | null {
  const m = /mailto:([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i.exec(html);
  if (!m) return null;
  const e = m[1].toLowerCase();
  return /(example|sentry|wixpress|domain)\./.test(e) ? null : e.slice(0, 200);
}

// Up to three of the site's own pages that look like booking pages.
function bookingLinks(html: string, base: string): string[] {
  const host = new URL(base).hostname.replace(/^www\./, "");
  const seen = new Set<string>();
  for (const a of attributes(html)) {
    if (seen.size >= 3) break;
    if (!BOOKING_WORDS.test(a) || /^(mailto|tel|javascript):/i.test(a) || /\.(pdf|jpe?g|png|gif|svg|css|js|ico|webp|mp4)(\?|$)/i.test(a)) continue;
    try {
      const u = new URL(a, base);
      u.hash = "";
      if (u.hostname.replace(/^www\./, "") !== host || u.toString() === base) continue;
      seen.add(u.toString());
    } catch { /* not a URL */ }
  }
  return [...seen];
}

export async function checkSite(website: string | null, prints: Fingerprint[]): Promise<SiteCheck> {
  const start = cleanWebsite(website);
  if (!start) return { status: "no_site", software: [], evidence: [], email: null, finalUrl: null };
  const home = await getPage(start);
  if ("error" in home) return { status: home.error, software: [], evidence: [], email: null, finalUrl: null };
  const found = new Map<string, Evidence>();
  detect(home.html, home.url, prints, found);
  let email = firstEmail(home.html);
  const more = await Promise.all(bookingLinks(home.html, home.url).map(getPage));
  for (const p of more) {
    if ("error" in p) continue;
    detect(p.html, p.url, prints, found);
    email ??= firstEmail(p.html);
  }
  // Square Appointments is also Square; keep the more specific one only.
  if (found.has("square-appointments")) found.delete("square");
  const evidence = [...found.values()];
  return { status: "checked", software: evidence.map((e) => e.slug), evidence, email, finalUrl: home.url };
}
