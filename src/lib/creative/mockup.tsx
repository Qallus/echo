import { CreativeImage } from "./render";
import type { Layout } from "./layout";
import type { FrameId } from "./mockup-options";
import { printInset, sizeById } from "./sizes";

// Device mockups for next/og (Satori): the design is drawn straight into the
// screen (crisp text, no AI), framed by simple vector devices on a backdrop.
// Satori: flexbox only, every multi-child box is display:flex.

export type Screen = { layout: Layout; art: string | null; logo: string | null; fonts?: { heading?: string | null; body?: string | null } };

type Props = {
  frame: FrameId; w: number; h: number; screens: Screen[];
  /** CSS background, or null with `scene` (a photo) or nothing (transparent). */
  background: string | null; scene: string | null; ui: boolean;
};

// Width / height of each device group, so it can be fitted to the canvas.
const ASPECT: Record<FrameId, number> = {
  phone: 0.49, phones: 1.44, laptop: 1.72, desktop: 1.36, tablet: 0.77, tv: 1.66, poster: 0.74,
  yard: 0.86, aframe: 0.6, banner: 1.9, retract: 0.4, cards: 1.35, framed: 0.7,
};

export function MockupImage(p: Props) {
  const a = ASPECT[p.frame];
  const fw = Math.min(p.w * 0.84, p.h * 0.8 * a); // device group width
  const [main, second = main, third = main] = p.screens;
  return (
    <div style={{ width: p.w, height: p.h, display: "flex", alignItems: "center", justifyContent: "center", position: "relative", fontFamily: "Geist", background: p.background ?? "transparent" }}>
      {p.scene ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.scene} alt="" style={{ position: "absolute", left: 0, top: 0, width: p.w, height: p.h, objectFit: "cover" }} />
      ) : null}
      {p.scene ? <div style={{ position: "absolute", left: 0, top: 0, width: p.w, height: p.h, display: "flex", background: "radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.35) 100%)" }} /> : null}
      {p.frame === "phone" ? <Phone width={fw} screen={main} ui={p.ui} /> : null}
      {p.frame === "phones" ? <Phones width={fw} screens={[second, main, third]} ui={p.ui} /> : null}
      {p.frame === "laptop" ? <Laptop width={fw} screen={main} /> : null}
      {p.frame === "desktop" ? <Desktop width={fw} screen={main} /> : null}
      {p.frame === "tablet" ? <Tablet width={fw} screen={main} /> : null}
      {p.frame === "tv" ? <Tv width={fw} screen={main} /> : null}
      {p.frame === "poster" ? <Poster width={fw} screen={main} /> : null}
      {p.frame === "yard" ? <Yard width={fw} screen={main} /> : null}
      {p.frame === "aframe" ? <AFrame width={fw} screen={main} /> : null}
      {p.frame === "banner" ? <Banner width={fw} screen={main} /> : null}
      {p.frame === "retract" ? <Retract width={fw} screen={main} /> : null}
      {p.frame === "cards" ? <Cards width={fw} screen={main} /> : null}
      {p.frame === "framed" ? <Framed width={fw} screen={main} /> : null}
    </div>
  );
}

function Shot({ s, w, h }: { s: Screen; w: number; h: number }) {
  return <CreativeImage layout={s.layout} art={s.art} logo={s.logo} fonts={s.fonts} w={Math.round(w)} h={Math.round(h)} />;
}

// A phone body (about 9:19.5) with the design filling the screen.
function Phone({ width, screen, ui }: { width: number; screen: Screen; ui: boolean }) {
  const bez = width * 0.035;
  const sw = width - bez * 2, sh = width * 2.05 - bez * 2;
  return (
    <div style={{ display: "flex", position: "relative", width, height: width * 2.05, background: "#0b0b0d", borderRadius: width * 0.15, padding: bez, boxShadow: `0 ${width * 0.12}px ${width * 0.28}px rgba(0,0,0,0.5), inset 0 0 0 ${width * 0.008}px #3a3a40` }}>
      <div style={{ display: "flex", flexDirection: "column", position: "relative", width: sw, height: sh, borderRadius: width * 0.12, overflow: "hidden", background: "#000" }}>
        {ui ? <Story s={screen} w={sw} h={sh} /> : <Shot s={screen} w={sw} h={sh} />}
        <div style={{ position: "absolute", top: width * 0.03, left: (sw - width * 0.3) / 2, width: width * 0.3, height: width * 0.085, borderRadius: width * 0.05, background: "#000", display: "flex" }} />
      </div>
    </div>
  );
}

// A story as the app shows it on a tall phone: the 9:16 story under the
// status bar (progress and name on top of it), the reply box below it.
function Story({ s, w, h }: { s: Screen; w: number; h: number }) {
  const u = w / 100;
  const top = h * 0.05, story = w * (16 / 9);
  const name = s.layout.text.brand || "Redial";
  return (
    <div style={{ display: "flex", flexDirection: "column", width: w, height: h, paddingTop: top }}>
      <div style={{ display: "flex", position: "relative", width: w, height: story, borderRadius: u * 3, overflow: "hidden" }}>
        <Shot s={s} w={w} h={story} />
        <div style={{ position: "absolute", left: 0, top: 0, width: w, display: "flex", flexDirection: "column", gap: u * 3, padding: `${u * 3}px ${u * 4}px`, background: "linear-gradient(180deg, rgba(0,0,0,0.35), rgba(0,0,0,0))" }}>
        <div style={{ display: "flex", gap: u * 1.2 }}>
          {[1, 0.35, 0.35].map((o, i) => <div key={i} style={{ display: "flex", flex: 1, height: u * 0.8, borderRadius: u, background: `rgba(255,255,255,${o})` }} />)}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: u * 2.5 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: u * 9, height: u * 9, borderRadius: u * 9, background: s.layout.colors.accent, color: s.layout.colors.accentFg, fontSize: u * 4.5, fontWeight: 900, border: `${u * 0.5}px solid #fff` }}>
            {name.slice(0, 1).toUpperCase()}
          </div>
          <div style={{ display: "flex", flexDirection: "column", color: "#fff" }}>
            <div style={{ display: "flex", fontSize: u * 4, fontWeight: 700 }}>{name}</div>
            <div style={{ display: "flex", fontSize: u * 3.2, opacity: 0.85 }}>Sponsored</div>
          </div>
        </div>
        </div>
      </div>
      <div style={{ display: "flex", flex: 1, alignItems: "center", gap: u * 3, padding: `0 ${u * 4}px` }}>
        <div style={{ display: "flex", flex: 1, alignItems: "center", height: u * 11, borderRadius: u * 6, border: `${u * 0.4}px solid rgba(255,255,255,0.85)`, color: "#fff", fontSize: u * 3.8, paddingLeft: u * 4 }}>Send message</div>
        <svg width={u * 8} height={u * 8} viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2 0 3.5 1.1 4.3 2.5.8-1.4 2.3-2.5 4.3-2.5 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" fill="none" stroke="#fff" strokeWidth="1.8" /></svg>
        <svg width={u * 8} height={u * 8} viewBox="0 0 24 24"><path d="M21.5 2.5L10.6 13.4M21.5 2.5l-7 19-3.9-8.1-8.1-3.9 19-7z" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" /></svg>
      </div>
    </div>
  );
}

// Three phones: the current design in front, two other versions behind.
function Phones({ width, screens, ui }: { width: number; screens: Screen[]; ui: boolean }) {
  const big = width / 2.95, small = big * 0.86; // a small gap between phones
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width, height: big * 2.05, position: "relative" }}>
      <div style={{ display: "flex", position: "absolute", left: 0, top: (big - small) * 1.02 }}><Phone width={small} screen={screens[0]} ui={ui} /></div>
      <div style={{ display: "flex", position: "absolute", right: 0, top: (big - small) * 1.02 }}><Phone width={small} screen={screens[2]} ui={ui} /></div>
      <div style={{ display: "flex", position: "absolute", left: (width - big) / 2, top: 0 }}><Phone width={big} screen={screens[1]} ui={ui} /></div>
    </div>
  );
}

function Laptop({ width, screen }: { width: number; screen: Screen }) {
  const lid = width / 1.16;
  const bez = lid * 0.03;
  const sw = lid - bez * 2, sh = lid * 0.625 - bez * 2;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width }}>
      <div style={{ display: "flex", width: lid, height: lid * 0.625, background: "#111114", borderRadius: `${lid * 0.03}px ${lid * 0.03}px 0 0`, padding: bez, boxShadow: `inset 0 0 0 ${lid * 0.004}px #3a3a40` }}>
        <div style={{ display: "flex", width: sw, height: sh, overflow: "hidden", borderRadius: lid * 0.006 }}><Shot s={screen} w={sw} h={sh} /></div>
      </div>
      <div style={{ display: "flex", justifyContent: "center", width, height: width * 0.03, background: "linear-gradient(180deg, #e7e8ec 0%, #b9bcc4 70%, #8d9099 100%)", borderRadius: `0 0 ${width * 0.04}px ${width * 0.04}px`, boxShadow: `0 ${width * 0.03}px ${width * 0.05}px rgba(0,0,0,0.35)` }}>
        <div style={{ display: "flex", width: width * 0.14, height: width * 0.01, background: "#a4a7b0", borderRadius: `0 0 ${width * 0.01}px ${width * 0.01}px` }} />
      </div>
    </div>
  );
}

function Desktop({ width, screen }: { width: number; screen: Screen }) {
  const bez = width * 0.018;
  const sw = width - bez * 2, sh = width * 0.5625;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width }}>
      <div style={{ display: "flex", width, padding: bez, paddingBottom: bez * 3, background: "#0f0f12", borderRadius: width * 0.02, boxShadow: `0 ${width * 0.03}px ${width * 0.06}px rgba(0,0,0,0.35)` }}>
        <div style={{ display: "flex", width: sw, height: sh, overflow: "hidden" }}><Shot s={screen} w={sw} h={sh} /></div>
      </div>
      <div style={{ display: "flex", width: width * 0.12, height: width * 0.1, background: "linear-gradient(90deg, #a9acb4, #e1e3e8, #a9acb4)" }} />
      <div style={{ display: "flex", width: width * 0.32, height: width * 0.02, background: "linear-gradient(180deg, #e1e3e8, #9a9da6)", borderRadius: width * 0.02, boxShadow: `0 ${width * 0.01}px ${width * 0.03}px rgba(0,0,0,0.3)` }} />
    </div>
  );
}

function Tablet({ width, screen }: { width: number; screen: Screen }) {
  const bez = width * 0.05;
  const sw = width - bez * 2, sh = width * 1.3 - bez * 2;
  return (
    <div style={{ display: "flex", width, height: width * 1.3, padding: bez, background: "#141417", borderRadius: width * 0.07, boxShadow: `0 ${width * 0.06}px ${width * 0.16}px rgba(0,0,0,0.45), inset 0 0 0 ${width * 0.006}px #3a3a40` }}>
      <div style={{ display: "flex", width: sw, height: sh, overflow: "hidden", borderRadius: width * 0.025 }}><Shot s={screen} w={sw} h={sh} /></div>
    </div>
  );
}

function Tv({ width, screen }: { width: number; screen: Screen }) {
  const bez = width * 0.008;
  const sw = width - bez * 2, sh = width * 0.5625;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width }}>
      <div style={{ display: "flex", width, padding: bez, background: "#09090b", borderRadius: width * 0.006, boxShadow: `0 ${width * 0.03}px ${width * 0.07}px rgba(0,0,0,0.45)` }}>
        <div style={{ display: "flex", width: sw, height: sh, overflow: "hidden" }}><Shot s={screen} w={sw} h={sh} /></div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", width: width * 0.7 }}>
        <div style={{ display: "flex", width: width * 0.012, height: width * 0.035, background: "#222", borderRadius: `0 0 ${width * 0.004}px ${width * 0.004}px` }} />
        <div style={{ display: "flex", width: width * 0.012, height: width * 0.035, background: "#222", borderRadius: `0 0 ${width * 0.004}px ${width * 0.004}px` }} />
      </div>
    </div>
  );
}

// A framed print: thin black frame, white mat, soft wall shadow.
function Poster({ width, screen }: { width: number; screen: Screen }) {
  const frame = width * 0.025, mat = width * 0.07;
  const sw = width - (frame + mat) * 2, sh = sw * (11 / 8.5);
  return (
    <div style={{ display: "flex", padding: frame, background: "#1b1b1d", boxShadow: `0 ${width * 0.05}px ${width * 0.12}px rgba(0,0,0,0.4)` }}>
      <div style={{ display: "flex", padding: mat, background: "#fbfaf7", boxShadow: `inset 0 0 ${width * 0.02}px rgba(0,0,0,0.15)` }}>
        <div style={{ display: "flex", width: sw, height: sh, overflow: "hidden" }}><Shot s={screen} w={sw} h={sh} /></div>
      </div>
    </div>
  );
}

// ---- print pieces --------------------------------------------------------------

/** A print size drawn trimmed: the full piece with bleed, cropped at the trim line. */
function PrintShot({ s, size, w }: { s: Screen; size: string; w: number }) {
  const p = sizeById(size);
  if (!p?.print) return <Shot s={s} w={w} h={w} />;
  const k = w / (p.print.inW * p.print.dpi);
  const bleed = p.print.bleed * p.print.dpi * k;
  const h = w * (p.print.inH / p.print.inW);
  return (
    <div style={{ display: "flex", width: w, height: h, overflow: "hidden", position: "relative" }}>
      <div style={{ display: "flex", position: "absolute", left: -bleed, top: -bleed }}>
        <CreativeImage layout={s.layout} art={s.art} logo={s.logo} fonts={s.fonts} w={Math.round(p.w * k)} h={Math.round(p.h * k)} inset={printInset(p, k)} />
      </div>
    </div>
  );
}

const shadow = (w: number, k = 1) => `0 ${w * 0.03 * k}px ${w * 0.08 * k}px rgba(0,0,0,0.4)`;

function Yard({ width, screen }: { width: number; screen: Screen }) {
  const stake = Math.max(2, width * 0.008);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width }}>
      <div style={{ display: "flex", boxShadow: shadow(width) }}><PrintShot s={screen} size="yard" w={width} /></div>
      <div style={{ display: "flex", justifyContent: "space-between", width: width * 0.62 }}>
        <div style={{ display: "flex", width: stake, height: width * 0.36, background: "linear-gradient(90deg, #6b7280, #d1d5db, #6b7280)" }} />
        <div style={{ display: "flex", width: stake, height: width * 0.36, background: "linear-gradient(90deg, #6b7280, #d1d5db, #6b7280)" }} />
      </div>
      <div style={{ display: "flex", width: width * 1.15, height: width * 0.05, marginTop: -width * 0.03, borderRadius: "50%", background: "radial-gradient(ellipse at 50% 50%, rgba(34,90,40,0.85) 0%, rgba(34,90,40,0) 70%)" }} />
    </div>
  );
}

function AFrame({ width, screen }: { width: number; screen: Screen }) {
  const rim = width * 0.04, inner = width - rim * 2;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width }}>
      <div style={{ display: "flex", padding: rim, background: "#1f2937", borderRadius: width * 0.03, boxShadow: shadow(width) }}>
        <PrintShot s={screen} size="aframe" w={inner} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", width: width * 1.06 }}>
        <div style={{ display: "flex", width: rim, height: width * 0.1, background: "#111827", borderRadius: `0 0 ${rim * 0.3}px ${rim * 0.3}px` }} />
        <div style={{ display: "flex", width: rim, height: width * 0.1, background: "#111827", borderRadius: `0 0 ${rim * 0.3}px ${rim * 0.3}px` }} />
      </div>
    </div>
  );
}

function Banner({ width, screen }: { width: number; screen: Screen }) {
  const g = width * 0.012;
  const grommet = { display: "flex", position: "absolute" as const, width: g, height: g, borderRadius: "50%", background: "#d4d4d8", border: `${g * 0.25}px solid #52525b` };
  const w = width * 0.92, h = w / 2;
  return (
    <div style={{ display: "flex", width, height: h, alignItems: "center", justifyContent: "center", position: "relative" }}>
      <div style={{ display: "flex", position: "relative", boxShadow: shadow(width, 0.6) }}>
        <PrintShot s={screen} size="banner-3x6" w={w} />
        <div style={{ ...grommet, left: g, top: g }} />
        <div style={{ ...grommet, right: g, top: g }} />
        <div style={{ ...grommet, left: g, bottom: g }} />
        <div style={{ ...grommet, right: g, bottom: g }} />
      </div>
    </div>
  );
}

function Retract({ width, screen }: { width: number; screen: Screen }) {
  const w = width * 0.9;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width }}>
      <div style={{ display: "flex", boxShadow: shadow(width, 0.5) }}><PrintShot s={screen} size="retract" w={w} /></div>
      <div style={{ display: "flex", width, height: width * 0.07, marginTop: -width * 0.02, borderRadius: width * 0.02, background: "linear-gradient(180deg, #e5e7eb 0%, #9ca3af 55%, #4b5563 100%)", boxShadow: shadow(width, 0.4) }} />
      <div style={{ display: "flex", justifyContent: "space-between", width: width * 0.9 }}>
        <div style={{ display: "flex", width: width * 0.18, height: width * 0.02, background: "#374151", borderRadius: width * 0.01 }} />
        <div style={{ display: "flex", width: width * 0.18, height: width * 0.02, background: "#374151", borderRadius: width * 0.01 }} />
      </div>
    </div>
  );
}

function Cards({ width, screen }: { width: number; screen: Screen }) {
  const w = width * 0.62, h = w * (2 / 3.5);
  const card = (rotate: number, left: number, top: number) => (
    <div style={{ display: "flex", position: "absolute", left, top, width: w, height: h, transform: `rotate(${rotate}deg)`, boxShadow: shadow(width, 0.5) }}>
      <PrintShot s={screen} size="card" w={w} />
    </div>
  );
  return (
    <div style={{ display: "flex", position: "relative", width, height: width / 1.35 }}>
      {card(-8, width * 0.04, width * 0.06)}
      {card(5, width * 0.34, width * 0.26 + h * 0.1)}
    </div>
  );
}

function Framed({ width, screen }: { width: number; screen: Screen }) {
  const frame = width * 0.04;
  return (
    <div style={{ display: "flex", padding: frame, background: "linear-gradient(135deg, #3f2a1d, #1c130d)", boxShadow: shadow(width) }}>
      <div style={{ display: "flex", boxShadow: `inset 0 0 ${width * 0.02}px rgba(0,0,0,0.4)` }}><PrintShot s={screen} size="wall-18x24" w={width - frame * 2} /></div>
    </div>
  );
}
