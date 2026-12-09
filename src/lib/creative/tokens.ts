// Design tokens: read what a company already has (W3C DTCG / Style
// Dictionary / Tokens Studio JSON, Figma variables, CSS variables, a Tailwind
// theme) into one small shape Redial's layouts use. No server code here: the
// Brand Kits tab previews an import before it's saved.

export type Roles = { primary?: string; secondary?: string; accent?: string; background?: string; text?: string };

export type KitTokens = {
  /** Every color found, by its token name (hex). */
  color: Record<string, string>;
  /** The colors that matter for layouts. */
  roles: Roles;
  font: { heading?: string; body?: string };
  radius: { button?: number; card?: number };
  /** Where they came from, e.g. "DTCG JSON". */
  source?: string;
};

export const EMPTY_TOKENS: KitTokens = { color: {}, roles: {}, font: {} , radius: {} };

type Leaf = { path: string; value: string; type?: string };

// ---- colors ---------------------------------------------------------------

const hex2 = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");
const rgbHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

// OKLCH → sRGB (Tailwind 4's default color format).
function oklchHex(L: number, C: number, H: number): string {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const gamma = (x: number) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  return rgbHex(gamma(lin[0]), gamma(lin[1]), gamma(lin[2]));
}

function hslHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbHex(255 * f(0), 255 * f(8), 255 * f(4));
}

const num = (s: string, pct = 1) => (s.trim().endsWith("%") ? (parseFloat(s) / 100) * pct : parseFloat(s));

/** A CSS color (hex, rgb, hsl, oklch) as #rrggbb, or null. */
export function toHex(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  let m = v.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    const h = m[1];
    if (h.length === 3 || h.length === 4) return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
    if (h.length === 6 || h.length === 8) return `#${h.slice(0, 6)}`;
    return null;
  }
  m = v.match(/^rgba?\(\s*([^)]+)\)$/);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    if (p.length >= 3) return rgbHex(num(p[0], 255), num(p[1], 255), num(p[2], 255));
  }
  m = v.match(/^hsla?\(\s*([^)]+)\)$/);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    if (p.length >= 3) return hslHex(parseFloat(p[0]), parseFloat(p[1]), parseFloat(p[2]));
  }
  m = v.match(/^oklch\(\s*([^)]+)\)$/);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    if (p.length >= 3) return oklchHex(num(p[0]), num(p[1], 0.4), parseFloat(p[2]) || 0);
  }
  // Bare shadcn-style "210 40% 98%" (hsl channels).
  m = v.match(/^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/);
  if (m) return hslHex(+m[1], +m[2], +m[3]);
  return null;
}

/** Figma's {r,g,b} (0..1) as hex. */
const figmaHex = (c: { r: number; g: number; b: number }) => rgbHex(c.r * 255, c.g * 255, c.b * 255);

// ---- reading formats ---------------------------------------------------------

function walkJson(node: unknown, path: string[], out: Leaf[]) {
  if (!node || typeof node !== "object") return;
  const o = node as Record<string, unknown>;
  // A token: DTCG ($value), Style Dictionary / Tokens Studio (value).
  const value = "$value" in o ? o.$value : "value" in o && typeof o.value !== "object" ? o.value : undefined;
  if (value !== undefined && value !== null) {
    const type = (o.$type ?? o.type) as string | undefined;
    const v = typeof value === "string" || typeof value === "number" ? String(value)
      : Array.isArray(value) ? value.join(", ") : "";
    if (v) out.push({ path: path.join("."), value: v, type });
    return;
  }
  for (const [k, child] of Object.entries(o)) if (!k.startsWith("$")) walkJson(child, [...path, k], out);
}

// Figma "Export variables" JSON: { variables: [{ name, resolvedType, valuesByMode }] }.
function figmaLeaves(o: Record<string, unknown>): Leaf[] {
  const vars = (o.variables ?? (o.meta as Record<string, unknown> | undefined)?.variables) as unknown;
  const list = Array.isArray(vars) ? vars : vars && typeof vars === "object" ? Object.values(vars) : [];
  const out: Leaf[] = [];
  for (const v of list as Record<string, unknown>[]) {
    const modes = (v.resolvedValuesByMode ?? v.valuesByMode) as Record<string, unknown> | undefined;
    const first = modes ? Object.values(modes)[0] : undefined;
    const val = first && typeof first === "object" && "resolvedValue" in (first as object) ? (first as { resolvedValue: unknown }).resolvedValue : first;
    const name = String(v.name ?? "").replace(/\//g, ".");
    if (val && typeof val === "object" && "r" in (val as object)) out.push({ path: name, value: figmaHex(val as { r: number; g: number; b: number }), type: "color" });
    else if (typeof val === "number" || typeof val === "string") out.push({ path: name, value: String(val), type: String(v.resolvedType ?? "").toLowerCase() });
  }
  return out;
}

// CSS custom properties: --brand-primary: #123456;
function cssLeaves(text: string): Leaf[] {
  const out: Leaf[] = [];
  for (const m of text.matchAll(/--([\w-]+)\s*:\s*([^;}{]+)[;}]/g)) out.push({ path: m[1].replace(/-/g, "."), value: m[2].trim() });
  return out;
}

// A Tailwind config (JS/TS): pulls `name: "value"` pairs under colors,
// fontFamily and borderRadius. Not executed, only read.
function tailwindLeaves(text: string): Leaf[] {
  const out: Leaf[] = [];
  const section = (key: string) => {
    const i = text.search(new RegExp(`${key}\\s*:\\s*\\{`));
    if (i < 0) return "";
    let depth = 0, j = text.indexOf("{", i);
    const start = j;
    for (; j < text.length; j++) {
      if (text[j] === "{") depth++;
      else if (text[j] === "}" && --depth === 0) break;
    }
    return text.slice(start, j + 1);
  };
  const pairs = (block: string, prefix: string) => {
    // nested: brand: { 500: "#..." } → brand.500
    const stack: string[] = [];
    for (const m of block.matchAll(/(['"]?[\w-]+['"]?)\s*:\s*(\{|\[[^\]]*\]|(['"`])([^'"`]+)\3)|\}/g)) {
      if (m[0] === "}") { stack.pop(); continue; }
      const key = m[1].replace(/['"]/g, "");
      if (m[2] === "{") { stack.push(key); continue; }
      const val = m[4] ?? m[2].replace(/[[\]'"`]/g, "");
      out.push({ path: [prefix, ...stack, key].join("."), value: val });
    }
  };
  pairs(section("colors"), "color");
  pairs(section("fontFamily"), "font");
  pairs(section("borderRadius"), "radius");
  return out;
}

// ---- normalizing ---------------------------------------------------------------

const ROLE_WORDS: [keyof Roles, RegExp][] = [
  ["primary", /(^|\.)(primary|brand|main)(\.|$|-?\d)/],
  ["secondary", /(^|\.)secondary(\.|$|-?\d)/],
  ["accent", /(^|\.)(accent|highlight|cta)(\.|$|-?\d)/],
  ["background", /(^|\.)(background|bg|surface|base|canvas|paper)(\.|$|-?\d)/],
  ["text", /(^|\.)(text|foreground|fg|ink|on-?surface|body|content)(\.|$|-?\d)/],
];

const px = (v: string) => {
  const m = v.trim().match(/^(-?\d+(?:\.\d+)?)(px|rem|em)?$/);
  if (!m) return null;
  return m[2] === "rem" || m[2] === "em" ? parseFloat(m[1]) * 16 : parseFloat(m[1]);
};
const cleanFont = (v: string) => v.split(",")[0].replace(/['"]/g, "").trim();

/** Normalizes leaves into the kit's token shape. */
function normalize(leaves: Leaf[], source: string): KitTokens {
  const t: KitTokens = { color: {}, roles: {}, font: {}, radius: {}, source };
  for (const leaf of leaves) {
    const p = leaf.path.toLowerCase();
    const type = leaf.type?.toLowerCase();
    if (/^\{.+\}$/.test(leaf.value)) continue; // a reference to another token: its target is read too
    const asColor = type === "color" || !type ? toHex(leaf.value) : null;
    if (asColor) {
      if (Object.keys(t.color).length < 60) t.color[leaf.path] = asColor;
      for (const [role, re] of ROLE_WORDS) if (!t.roles[role] && re.test(p)) t.roles[role] = asColor;
      continue;
    }
    if (type === "fontfamily" || /font.?family|(^|\.)font(s)?\./.test(p) || p.startsWith("font.")) {
      const f = cleanFont(leaf.value);
      if (!f || /^\d/.test(f)) continue;
      if (/head|display|title/.test(p)) t.font.heading ??= f;
      else if (/body|text|base|sans|copy/.test(p)) t.font.body ??= f;
      else t.font.body ??= f;
      continue;
    }
    if (/radius|rounded|corner/.test(p)) {
      const n = px(leaf.value);
      if (n === null) continue;
      if (/button|btn|control|pill/.test(p)) t.radius.button ??= n;
      else if (/card|panel|surface|lg|md/.test(p)) t.radius.card ??= n;
      else t.radius.button ??= n;
    }
  }
  t.font.heading ??= t.font.body;
  // No named roles: use the first colors found.
  const list = Object.values(t.color);
  if (!t.roles.primary && list.length) t.roles.primary = list[0];
  return t;
}

/** Reads a pasted or uploaded tokens file. Throws a readable error if it can't. */
export function parseTokens(text: string, filename = ""): KitTokens {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("The file is empty.");
  if (/^[{[]/.test(trimmed)) {
    let json: unknown;
    try { json = JSON.parse(trimmed); } catch { throw new Error("That JSON couldn't be read. Check for a missing comma or quote."); }
    const o = json as Record<string, unknown>;
    if (o && typeof o === "object" && ("variables" in o || (o.meta && typeof o.meta === "object" && "variables" in (o.meta as object)))) {
      return check(normalize(figmaLeaves(o), "Figma variables"));
    }
    const leaves: Leaf[] = [];
    walkJson(json, [], leaves);
    const dtcg = trimmed.includes('"$value"');
    return check(normalize(leaves, dtcg ? "Design tokens (DTCG)" : "Tokens JSON"));
  }
  if (/--[\w-]+\s*:/.test(trimmed) && !/module\.exports|export default|satisfies Config/.test(trimmed)) {
    return check(normalize(cssLeaves(trimmed), /@theme/.test(trimmed) ? "Tailwind theme (CSS)" : "CSS variables"));
  }
  if (/colors\s*:|fontFamily\s*:/.test(trimmed) || /tailwind/i.test(filename)) {
    return check(normalize(tailwindLeaves(trimmed), "Tailwind config"));
  }
  throw new Error("Use tokens JSON (DTCG, Style Dictionary, Tokens Studio or Figma variables), CSS variables or a Tailwind config.");
}

function check(t: KitTokens): KitTokens {
  if (!Object.keys(t.color).length && !t.font.heading && t.radius.button === undefined) throw new Error("No colors, fonts or corner sizes were found in that file.");
  return t;
}

// ---- using tokens ------------------------------------------------------------

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const mix = (a: string, b: string, t: number) => {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const ch = (s: number) => ((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t;
  return rgbHex(ch(16), ch(8), ch(0));
};

/** The four layout colors from a kit's tokens. */
export function layoutColors(t: KitTokens): { bg: string; fg: string; accent: string; accentFg: string } | null {
  const accent = t.roles.primary ?? t.roles.accent;
  if (!accent) return null;
  const bg = t.roles.background && lum(t.roles.background) > 0.6 ? t.roles.background : mix(accent, "#ffffff", 0.88);
  const fg = t.roles.text && Math.abs(lum(t.roles.text) - lum(bg)) > 0.4 ? t.roles.text : mix(accent, "#000000", 0.8);
  return { bg, fg, accent, accentFg: lum(accent) > 0.45 ? "#111111" : "#ffffff" };
}

/** Distance between two colors (0 same … ~442 black/white). */
export function colorDistance(a: string, b: string) {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  return Math.hypot(((x >> 16) & 255) - ((y >> 16) & 255), ((x >> 8) & 255) - ((y >> 8) & 255), (x & 255) - (y & 255));
}

/** The kit as W3C design tokens (DTCG) JSON, to take back to their tools. */
export function toDtcg(kit: { name: string; tokens: KitTokens; colors: Record<string, string | undefined>; components?: { button?: string; uppercase?: boolean } }) {
  const color: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(kit.tokens.roles)) if (v) color[k] = { $type: "color", $value: v };
  for (const [k, v] of Object.entries(kit.colors)) if (v) color[`layout-${k}`] = { $type: "color", $value: v };
  const palette: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(kit.tokens.color)) palette[k.replace(/\./g, "-")] = { $type: "color", $value: v };
  return {
    $description: `${kit.name} design tokens, exported from Redial`,
    color: { ...color, palette },
    font: {
      ...(kit.tokens.font.heading ? { heading: { $type: "fontFamily", $value: kit.tokens.font.heading } } : {}),
      ...(kit.tokens.font.body ? { body: { $type: "fontFamily", $value: kit.tokens.font.body } } : {}),
    },
    radius: {
      ...(kit.tokens.radius.button !== undefined ? { button: { $type: "dimension", $value: `${kit.tokens.radius.button}px` } } : {}),
      ...(kit.tokens.radius.card !== undefined ? { card: { $type: "dimension", $value: `${kit.tokens.radius.card}px` } } : {}),
    },
  };
}
