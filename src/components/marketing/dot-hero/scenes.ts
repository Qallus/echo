// The dot field's scenes. Each one draws a small picture (one pixel per dot)
// on a hidden canvas every frame: black where dots should be big, green
// where they should take the accent color. The field reads it and eases
// every dot toward it, so changing scenes morphs one picture into the next.

export type Box = { x: number; y: number; s: number }; // a square area, in dots
export type Scene = {
  id: "ring" | "live" | "book" | "protect";
  draw: (c: CanvasRenderingContext2D, t: number, box: Box) => void; // t: seconds since the scene began
};

const INK = "#000";
const ACCENT = "#0f0";

// Lucide outlines (ISC license), 24×24.
const PHONE = "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z";
const SHIELD = "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z";
const paths = new Map<string, Path2D>();
const path = (d: string) => { let p = paths.get(d); if (!p) { p = new Path2D(d); paths.set(d, p); } return p; };

const ease = (x: number) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);

// Circles spreading out from a point, fading as they grow.
function rings(c: CanvasRenderingContext2D, cx: number, cy: number, t: number, max: number, color: string, every = 1.1) {
  c.strokeStyle = color;
  for (let k = 0; k < 3; k++) {
    const p = ((t + k * every / 3) % every) / every;
    c.globalAlpha = (1 - p) * 0.9;
    c.lineWidth = Math.max(1.5, max * 0.09 * (1 - p));
    c.beginPath(); c.arc(cx, cy, max * (0.35 + p * 0.65), 0, Math.PI * 2); c.stroke();
  }
  c.globalAlpha = 1;
}

// The Redial mark: six bars, moving like an equalizer (a live call).
const BARS = [0.26, 0.64, 1, 0.46, 0.76, 0.26];
const live: Scene = {
  id: "live",
  draw(c, t, { x, y, s }) {
    const gap = s * 0.11, w = s * 0.075, cx = x + s / 2, cy = y + s / 2;
    BARS.forEach((h, i) => {
      const k = 0.55 + 0.45 * Math.abs(Math.sin(t * (2.1 + i * 0.37) + i * 1.3));
      const bh = Math.max(w, s * 0.62 * h * k);
      const bx = cx + (i - 2.5) * gap - w / 2;
      c.fillStyle = i === 2 || i === 4 ? ACCENT : INK;
      c.beginPath(); c.roundRect(bx, cy - bh / 2, w, bh, w / 2); c.fill();
    });
  },
};

// A handset that rings (a shake every second) with circles spreading out.
const ring: Scene = {
  id: "ring",
  draw(c, t, { x, y, s }) {
    const cx = x + s / 2, cy = y + s / 2, size = s * 0.56;
    rings(c, cx, cy, t, s * 0.5, ACCENT);
    const shake = (t % 1) < 0.45 ? Math.sin(t * 38) * 0.14 : 0;
    c.save();
    c.translate(cx, cy); c.rotate(shake); c.scale(size / 24, size / 24); c.translate(-12, -12);
    // Filled and outlined, so the handset reads as a solid shape in dots.
    c.fillStyle = INK; c.strokeStyle = INK; c.lineWidth = 2.4; c.lineJoin = "round";
    c.fill(path(PHONE)); c.stroke(path(PHONE));
    c.restore();
  },
};

// A calendar; the booked day drops in and lights up.
const book: Scene = {
  id: "book",
  draw(c, t, { x, y, s }) {
    const w = s * 0.7, h = s * 0.62, left = x + (s - w) / 2, top = y + (s - h) / 2 + s * 0.04;
    const line = Math.max(1.5, s * 0.045);
    c.fillStyle = INK; c.strokeStyle = INK; c.lineWidth = line;
    c.beginPath(); c.roundRect(left, top, w, h, s * 0.06); c.stroke();
    c.fillRect(left, top, w, h * 0.2); // header
    for (const k of [0.28, 0.72]) { c.beginPath(); c.roundRect(left + w * k - line / 2, top - s * 0.07, line, s * 0.13, line / 2); c.fill(); }
    const cols = 5, rows = 3, pad = w * 0.08, cw = (w - pad * 2) / cols, ch = (h * 0.8 - pad * 1.5) / rows;
    const pick = { col: 3, row: 1 };
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
      const cx = left + pad + q * cw + cw / 2, cy = top + h * 0.2 + pad * 0.75 + r * ch + ch / 2;
      if (q === pick.col && r === pick.row) {
        const k = ease((t - 0.6) / 0.6), drop = (1 - k) * s * 0.25;
        c.fillStyle = ACCENT; c.globalAlpha = k;
        c.beginPath(); c.roundRect(cx - cw * 0.38, cy - ch * 0.38 - drop, cw * 0.76, ch * 0.76, cw * 0.12); c.fill();
        c.globalAlpha = 1; c.fillStyle = INK;
      } else {
        c.globalAlpha = 0.45;
        c.beginPath(); c.arc(cx, cy, Math.min(cw, ch) * 0.13, 0, Math.PI * 2); c.fill();
        c.globalAlpha = 1;
      }
    }
  },
};

// A shield with a check: a scam call stopped.
const protect: Scene = {
  id: "protect",
  draw(c, t, { x, y, s }) {
    const cx = x + s / 2, cy = y + s / 2, size = s * 0.62;
    const pulse = 1 + Math.sin(t * 3) * 0.02;
    c.save();
    c.translate(cx, cy); c.scale(size / 24 * pulse, size / 24 * pulse); c.translate(-12, -12);
    c.fillStyle = INK; c.fill(path(SHIELD));
    const k = ease((t - 0.5) / 0.7);
    if (k > 0) {
      c.strokeStyle = ACCENT; c.lineWidth = 2.2; c.lineCap = "round"; c.lineJoin = "round";
      c.beginPath(); c.moveTo(8.5, 12.2);
      const a = Math.min(k * 2, 1), b = Math.max(k * 2 - 1, 0);
      c.lineTo(8.5 + 2.5 * a, 12.2 + 2.5 * a);
      if (b > 0) c.lineTo(11 + 4.8 * b, 14.7 - 5.6 * b);
      c.stroke();
    }
    c.restore();
  },
};

export const SCENES: Scene[] = [ring, live, book, protect];
