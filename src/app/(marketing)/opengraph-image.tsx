import { ImageResponse } from "next/og";

// The picture shown when a redial.si page is shared (Facebook, LinkedIn, X,
// iMessage, Slack). One branded card for every public page.
export const alt = "Redial: your AI assistant answers. You take the calls that matter.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BARS = [70, 140, 220, 120, 190, 90];

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0a0a0a", color: "#fafafa", padding: "72px 80px", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            {[22, 40, 58, 34, 50, 26].map((h, i) => <div key={i} style={{ width: 9, height: h, borderRadius: 9, background: "#fafafa" }} />)}
          </div>
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: 12 }}>REDIAL</div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 40 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 760 }}>
            <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>Your AI assistant answers. You take the calls that matter.</div>
            <div style={{ fontSize: 30, color: "#a1a1aa", lineHeight: 1.3 }}>Call screening, scam protection, recordings and transcripts. Start free at redial.si</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14, height: 240 }}>
            {BARS.map((h, i) => <div key={i} style={{ width: 22, height: h, borderRadius: 22, background: i % 2 ? "#52525b" : "#fafafa" }} />)}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
