import type { Layout } from "./layout";

// Draws a design at any size for next/og (Satori): only flexbox and inline
// styles, every multi-child box is display:flex. Units scale from the short
// side so one layout works from a 320×50 banner to a 1920×1080 hero.

/** `fonts`: family names of the brand kit's fonts, when the route loaded them. */
/** `inset` (print): bleed plus safe margin in px. The picture and background run
 *  to the edge; words, logo and buttons stay inside. */
type Props = { layout: Layout; art: string | null; w: number; h: number; logo?: string | null; fonts?: { heading?: string | null; body?: string | null }; inset?: number };

const headFont = (f: Props["fonts"]) => f?.heading ?? f?.body ?? FONT;
const caps = (l: Layout): React.CSSProperties => (l.style?.uppercase ? { textTransform: "uppercase" } : {});

const FONT = "Geist";

/** A headline size that keeps the longest word inside `width` (k = width of
 *  one character in ems: about 0.6 for mixed case, 0.72 for heavy capitals). */
const fit = (layout: Layout, width: number, max: number, k = 0.6) => {
  const text = layout.text.headline;
  max *= scaleOf(layout);
  const longest = Math.max(4, ...text.split(/\s+/).map((w) => w.length));
  return Math.min(max, width / (longest * k));
};

/** Headline size from the editor (1 = automatic). */
const scaleOf = (l: Layout) => Math.min(1.5, Math.max(0.6, l.scale ?? 1));

export function CreativeImage(p: Props) {
  const i = p.inset ?? 0;
  const ratio = (p.w - 2 * i) / (p.h - 2 * i);
  if (ratio >= 2.5) return <Banner {...p} />;
  if (ratio <= 0.4) return <Tower {...p} />;
  if (p.layout.template === "sticker") return <Sticker {...p} />;
  if (p.layout.template === "split") return ratio > 1.3 ? <SplitRow {...p} /> : <SplitColumn {...p} />;
  return <Photo {...p} />;
}

// The logo when the kit has one, else the brand name in the given style.
function Brand({ logo, name, height, style, light }: { logo?: string | null; name: string; height: number; style: React.CSSProperties; light?: boolean }) {
  if (logo) {
    return (
      <div style={{ display: "flex", background: light ? "rgba(255,255,255,0.92)" : "transparent", borderRadius: height * 0.25, padding: light ? height * 0.18 : 0 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" style={{ height, maxWidth: height * 4, objectFit: "contain" }} />
      </div>
    );
  }
  return <div style={{ display: "flex", ...style }}>{name}</div>;
}

function Art({ art, style }: { art: string | null; style?: React.CSSProperties }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (art) return <img src={art} alt="" style={{ objectFit: "cover", ...style }} />;
  return <div style={{ display: "flex", background: "linear-gradient(135deg, #3b3b4f, #8b5cf6)", ...style }} />;
}

const RADIUS = { pill: 0.7, rounded: 0.3, square: 0.08 } as const;

function Pill({ text, bg, fg, size, shape = "pill" }: { text: string; bg: string; fg: string; size: number; shape?: keyof typeof RADIUS }) {
  if (!text) return null;
  return (
    <div style={{ display: "flex", alignItems: "center", background: bg, color: fg, fontSize: size, fontWeight: 700, padding: `${size * 0.45}px ${size * 1.1}px`, borderRadius: size * RADIUS[shape], boxShadow: "0 6px 18px rgba(0,0,0,0.25)" }}>
      {text}
    </div>
  );
}

function Photo({ layout, art, w, h, logo, fonts, inset: i = 0 }: Props) {
  const { colors: c, text: t } = layout;
  const u = (Math.min(w, h) - 2 * i) / 100;
  return (
    <div style={{ width: w, height: h, display: "flex", position: "relative", fontFamily: fonts?.body ?? FONT, color: "#fff" }}>
      <Art art={art} style={{ position: "absolute", left: 0, top: 0, width: w, height: h }} />
      <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, display: "flex", background: "linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 28%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.78) 100%)" }} />
      <div style={{ position: "absolute", left: i + u * 6, top: i + u * 6, display: "flex" }}>
        <Brand logo={logo} name={t.brand} height={u * 9} light style={{ fontSize: u * 5, fontWeight: 900, letterSpacing: u * 0.2, textTransform: "uppercase" }} />
      </div>
      <div style={{ position: "absolute", left: i + u * 6, right: i + u * 6, bottom: i + u * 7, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: u * 2.5 }}>
        <div style={{ display: "flex", fontFamily: headFont(fonts), ...caps(layout), fontSize: fit(layout, w - 2 * i - u * 12, u * 12), fontWeight: 900, lineHeight: 1, letterSpacing: -u * 0.3 }}>{t.headline}</div>
        {t.subhead ? <div style={{ display: "flex", fontSize: u * 4.6, lineHeight: 1.25, opacity: 0.92 }}>{t.subhead}</div> : null}
        <div style={{ display: "flex", alignItems: "center", gap: u * 3, marginTop: u * 1.5 }}>
          <Pill shape={layout.style?.button} text={t.cta} bg={c.accent} fg={c.accentFg} size={u * 4.4} />
          {t.footer ? <div style={{ display: "flex", fontSize: u * 3.6, opacity: 0.9 }}>{t.footer}</div> : null}
        </div>
      </div>
    </div>
  );
}

function Sticker({ layout, art, w, h, logo, fonts, inset: i = 0 }: Props) {
  const { colors: c, text: t } = layout;
  const u = (Math.min(w, h) - 2 * i) / 100;
  return (
    <div style={{ width: w, height: h, display: "flex", position: "relative", fontFamily: fonts?.body ?? FONT, alignItems: "center", justifyContent: "center" }}>
      <Art art={art} style={{ position: "absolute", left: 0, top: 0, width: w, height: h }} />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", maxWidth: (w - 2 * i) * 0.82, background: c.accent, color: c.accentFg, border: `${u * 1.4}px solid #ffffff`, borderRadius: u * 7, padding: `${u * 5}px ${u * 7}px`, transform: "rotate(-3deg)", boxShadow: "0 18px 40px rgba(0,0,0,0.35)" }}>
        <Brand logo={logo} name={t.brand} height={u * 8} light style={{ fontSize: u * 5, fontWeight: 700, letterSpacing: u * 0.15, textTransform: "uppercase", opacity: 0.95 }} />
        <div style={{ display: "flex", textAlign: "center", fontFamily: headFont(fonts), ...caps(layout), fontSize: fit(layout, (w - 2 * i) * 0.82 - u * 17, u * 13, 0.74), fontWeight: 900, lineHeight: 0.98, marginTop: u * 1.5, textTransform: "uppercase" }}>{t.headline}</div>
        {t.subhead ? <div style={{ display: "flex", textAlign: "center", fontSize: u * 4.2, marginTop: u * 2 }}>{t.subhead}</div> : null}
      </div>
      {t.footer || t.cta ? (
        <div style={{ position: "absolute", bottom: i + u * 7, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
          <Pill shape={layout.style?.button} text={t.footer || t.cta} bg="#ffffff" fg="#1f1a17" size={u * 4.2} />
        </div>
      ) : null}
    </div>
  );
}

function SplitColumn({ layout, art, w, h, logo, fonts, inset: i = 0 }: Props) {
  const { colors: c, text: t } = layout;
  const u = (Math.min(w, h) - 2 * i) / 100;
  const tall = (h - 2 * i) / (w - 2 * i) > 1.3;
  const pad = u * 5;
  return (
    <div style={{ width: w, height: h, display: "flex", flexDirection: "column", fontFamily: fonts?.body ?? FONT, background: c.accent, padding: i + pad, gap: pad * 0.6 }}>
      <div style={{ display: "flex", flexDirection: "column", background: c.bg, color: c.fg, borderRadius: u * 5, padding: `${u * 5}px ${u * 6}px`, gap: u * 1.5 }}>
        <Brand logo={logo} name={t.brand} height={u * 7} style={{ fontSize: u * 4.6, fontWeight: 900, color: c.accent, textTransform: "uppercase", letterSpacing: u * 0.15 }} />
        <div style={{ display: "flex", fontFamily: headFont(fonts), ...caps(layout), fontSize: fit(layout, w - 2 * i - u * 22, u * (tall ? 10.5 : 7)), fontWeight: 900, lineHeight: 1, letterSpacing: -u * 0.25 }}>{t.headline}</div>
        {t.subhead && tall ? <div style={{ display: "flex", fontSize: u * 4.2, lineHeight: 1.25, opacity: 0.85 }}>{t.subhead}</div> : null}
      </div>
      <div style={{ display: "flex", flex: 1, position: "relative", borderRadius: u * 5, overflow: "hidden" }}>
        <Art art={art} style={{ width: "100%", height: "100%" }} />
        <div style={{ position: "absolute", bottom: u * 4, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
          <Pill shape={layout.style?.button} text={t.footer || t.cta} bg="#ffffff" fg="#1f1a17" size={u * 4.2} />
        </div>
      </div>
    </div>
  );
}

function SplitRow({ layout, art, w, h, logo, fonts, inset: i = 0 }: Props) {
  const { colors: c, text: t } = layout;
  const u = (Math.min(w, h) - 2 * i) / 100;
  return (
    <div style={{ width: w, height: h, display: "flex", fontFamily: fonts?.body ?? FONT, background: c.bg, color: c.fg }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: w * 0.46, padding: u * 8, paddingLeft: i + u * 8, paddingTop: i + u * 8, paddingBottom: i + u * 8, gap: u * 3 }}>
        <Brand logo={logo} name={t.brand} height={u * 9} style={{ fontSize: u * 5.5, fontWeight: 900, color: c.accent, textTransform: "uppercase", letterSpacing: u * 0.2 }} />
        <div style={{ display: "flex", fontFamily: headFont(fonts), ...caps(layout), fontSize: fit(layout, w * 0.46 - i - u * 16, u * 12), fontWeight: 900, lineHeight: 1, letterSpacing: -u * 0.3 }}>{t.headline}</div>
        {t.subhead ? <div style={{ display: "flex", fontSize: u * 5, lineHeight: 1.25, opacity: 0.85 }}>{t.subhead}</div> : null}
        <div style={{ display: "flex", marginTop: u * 2 }}><Pill shape={layout.style?.button} text={t.cta} bg={c.accent} fg={c.accentFg} size={u * 5} /></div>
        {t.footer ? <div style={{ display: "flex", fontSize: u * 4, opacity: 0.8 }}>{t.footer}</div> : null}
      </div>
      <Art art={art} style={{ width: w * 0.54, height: h }} />
    </div>
  );
}

// Very wide: leaderboards, mobile banners, email headers.
function Banner({ layout, art, w, h: full, logo, fonts, inset: i = 0 }: Props) {
  const { colors: c, text: t } = layout;
  const h = full - 2 * i; // type is sized from the trim height
  const pad = h * 0.14;
  return (
    <div style={{ width: w, height: full, display: "flex", alignItems: "center", fontFamily: fonts?.body ?? FONT, background: c.bg, color: c.fg }}>
      <Art art={art} style={{ width: Math.min(w * 0.3, h * 1.6) + i, height: full }} />
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between", padding: `0 ${i + pad * 1.5}px 0 ${pad * 1.5}px`, gap: pad }}>
        <div style={{ display: "flex", flexDirection: "column", gap: h * 0.04 }}>
          <Brand logo={logo} name={t.brand} height={h * 0.22} style={{ fontSize: h * 0.16, fontWeight: 900, color: c.accent, textTransform: "uppercase", letterSpacing: h * 0.01 }} />
          <div style={{ display: "flex", fontFamily: headFont(fonts), ...caps(layout), fontSize: Math.min(h * 0.3 * scaleOf(layout), h * 0.42), fontWeight: 900, lineHeight: 1 }}>{t.headline}</div>
        </div>
        <Pill shape={layout.style?.button} text={t.cta} bg={c.accent} fg={c.accentFg} size={h * 0.2} />
      </div>
    </div>
  );
}

// Very tall: skyscrapers.
function Tower({ layout, art, w, h, logo, fonts, inset: i = 0 }: Props) {
  const { colors: c, text: t } = layout;
  const u = (w - 2 * i) / 100;
  return (
    <div style={{ width: w, height: h, display: "flex", flexDirection: "column", fontFamily: fonts?.body ?? FONT, background: c.bg, color: c.fg }}>
      <div style={{ display: "flex", flexDirection: "column", padding: i + u * 9, paddingBottom: u * 9, gap: u * 4 }}>
        <Brand logo={logo} name={t.brand} height={u * 16} style={{ fontSize: u * 10, fontWeight: 900, color: c.accent, textTransform: "uppercase" }} />
        <div style={{ display: "flex", fontFamily: headFont(fonts), ...caps(layout), fontSize: fit(layout, w - 2 * i - u * 18, u * 17), fontWeight: 900, lineHeight: 1 }}>{t.headline}</div>
      </div>
      <Art art={art} style={{ width: w, flex: 1 }} />
      <div style={{ display: "flex", justifyContent: "center", padding: u * 8, paddingBottom: i + u * 8 }}>
        <Pill shape={layout.style?.button} text={t.cta} bg={c.accent} fg={c.accentFg} size={u * 10} />
      </div>
    </div>
  );
}
