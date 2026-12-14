import fs from "node:fs";
import path from "node:path";
import { Fraunces } from "next/font/google";
import { ART, type Art } from "@/components/marketing/call-home/art";
import { AnswerAct, CloseAct, EaseAct, NoiseAct, OrderAct, RingAct } from "@/components/marketing/call-home/acts";
import { ControlAct, SilenceAct } from "@/components/marketing/call-home/office-scene";
import { CodeWordAct } from "@/components/marketing/call-home/code-word";
import { StatusBar } from "@/components/marketing/call-home/status-bar";

// Homepage option: the whole page is one phone call, played out under the
// visitor's scroll, from first ring to "her phone never rang". Script:
// .claude/skills/scroll-craft/redial_scrollcraft_script.md. Not indexed.
export const metadata = {
  title: "Redial · Your phone rings. Redial answers first.",
  robots: { index: false, follow: false },
};

const display = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap" });

// Which photographs exist yet (each act has a painted stand-in until then).
function loadArt(): Art {
  const dir = path.join(process.cwd(), "public/marketing/call-home");
  return Object.fromEntries(ART.map((n) => [n, fs.existsSync(path.join(dir, `${n}.webp`))]));
}

// The page's own styles. Plain CSS rather than arbitrary Tailwind values, so
// they can't go missing from a stale Tailwind build.
const STYLES = `
.ch-display { font-family: var(--font-fraunces), Georgia, serif; letter-spacing: -0.015em; }
:root { --ch-row: 4.25rem; } @media (min-width: 48rem) { :root { --ch-row: 4.75rem; } }
.ch-canvas { background: #0e0c0a; } .ch-canvas2 { background: #14110e; } .ch-surface { background: #1a1612; }
.ch-bg-ink { background: #f4ece1; } .ch-bg-blue { background: #6f8cff; } .ch-bg-card { background: rgb(17 19 26 / 0.9); }
.ch-bg-pill { background: rgb(14 12 10 / 0.8); }
.ch-ink { color: #f4ece1; } .ch-ink85 { color: rgb(244 236 225 / 0.85); } .ch-ink2 { color: #cfc4b6; } .ch-soft { color: #a89a8a; }
.ch-blue { color: #6f8cff; } .ch-blue2 { color: #8fa3ff; } .ch-blue3 { color: #9db0ff; }
.ch-dark { color: #15110f; } .ch-dark60 { color: rgb(21 17 15 / 0.6); }
.ch-t11 { font-size: 11px; line-height: 1rem; } .ch-lh105 { line-height: 1.05; }
.ch-w3 { width: 3px; } .ch-gap3 { gap: 3px; } .ch-w62 { width: 62%; } .ch-pb14 { padding-bottom: 14vh; }
.ch-h78 { height: 78%; } .ch-h58 { height: 58%; } .ch-h19 { height: 19rem; } .ch-minh22 { min-height: 22rem; }
.ch-screen { height: calc(100svh - 3.5rem); } .ch-minscreen { min-height: calc(100svh - 3.5rem); }
.ch-sh { box-shadow: 0 18px 40px -16px rgb(0 0 0 / 0.8); }
.ch-btn-on { border-color: #2f5bff; background: #2f5bff; color: #fff; }
.ch-btn-off { background: rgb(255 255 255 / 0.03); color: #f4ece1; } .ch-btn-off:hover { background: rgb(255 255 255 / 0.07); }
.ch-input::placeholder { color: rgb(168 154 138 / 0.6); } .ch-input:focus { border-color: #2f5bff; }
.ch-botfade { background: linear-gradient(to top, rgb(14 12 10 / 0.92) 25%, transparent); }
.ch-topfade { background: linear-gradient(to bottom, #0e0c0a 50%, transparent); }
.ch-scrim-hero { background: linear-gradient(90deg, rgb(14 12 10 / 0.88), rgb(14 12 10 / 0.6) 50%, transparent); }
@keyframes ch-fade-in { from { opacity: 0; transform: translateY(0.25em); } to { opacity: 1; transform: none; } }
.ch-fade-in { animation: ch-fade-in 0.5s ease-out both; }
@media (prefers-reduced-motion: reduce) { .ch-fade-in { animation: none; } }
@keyframes ch-hl-pulse { 0%,100% { box-shadow: 0 0 0 0 rgb(195 255 0 / 0.75); } 50% { box-shadow: 0 0 0 6px rgb(195 255 0 / 0.2); } }
.ch-hl-pulse { border-color: #c3ff00; animation: ch-hl-pulse 1.6s ease-in-out infinite; }
@keyframes ch-slide-out { from { opacity: 0; transform: translateX(-1.5rem); } to { opacity: 1; transform: none; } }
.ch-slide-out { animation: ch-slide-out 0.5s 0.3s ease-out both; }
@media (prefers-reduced-motion: reduce) { .ch-hl-pulse, .ch-slide-out { animation: none; } }
.ch-scrim-close { background: linear-gradient(90deg, rgb(14 12 10 / 0.85), rgb(14 12 10 / 0.35) 70%); }
.ch-scrim-panel { background: linear-gradient(0deg, rgb(14 12 10 / 0.85), transparent 55%); }
.ch-scrim-silence { background: linear-gradient(0deg, rgb(14 12 10 / 0.7), transparent 60%); }
.ch-mask { -webkit-mask-image: linear-gradient(to bottom, transparent, #000 18%); mask-image: linear-gradient(to bottom, transparent, #000 18%); }
.ch-stage-x { translate: -62% 0; }
.ch-o-phone { transform-origin: 65% 80%; }
.ch-glow { position: absolute; top: 79%; left: 65%; width: 9%; height: 6%; translate: -50% -50%; border-radius: 50%; }
.ch-card-spot { position: absolute; top: 73%; left: 57.5%; width: 14rem; translate: 0 -100%; }
.ch-padtrack { padding-left: max(1.25rem, calc((100vw - 72rem) / 2 + 1.5rem)); }
.ch-cols-a, .ch-cols-b, .ch-cols-2 { grid-template-columns: minmax(0, 1fr); }
.ch-phone { left: 50%; top: 50%; height: 68%; aspect-ratio: 9 / 19; max-width: 86vw; padding: 0.55rem; border-radius: 2.6rem; background: #1d1b19; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.08), 0 40px 80px -20px rgb(0 0 0 / 0.7); }
.ch-phone-screen { border-radius: 2.1rem; overflow: hidden; }
@media (min-width: 48rem) { .ch-phone { height: 78%; } .ch-cap { top: auto; bottom: 1.5rem; } }
@media (min-width: 64rem) {
  .ch-cap { inset: 50% auto auto calc(50% - (100svh - 3.5rem) * 0.19 - 2.5rem - 16rem); width: 16rem; padding: 0; text-align: left; translate: 0 -50%; }
}
@media (min-width: 48rem) {
  .ch-stage-x { translate: -50% 0; }
  .ch-md-h78 { height: 78%; }
  .ch-cols-a { grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); }
  .ch-cols-b { grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); }
  .ch-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
/* The phone buzzes in short bursts, and its screen light pulses on the caller card with it. */
@keyframes ch-buzz { 0%,40%,100% { translate: 0 0 } 5%,15%,25%,35% { translate: -1px 0 } 10%,20%,30% { translate: 1px 0 } }
.ch-buzz { animation: ch-buzz 1.1s linear infinite; }
@keyframes ch-screenlight { 0%,100% { opacity: 0.45 } 20% { opacity: 1 } 45% { opacity: 0.6 } }
.ch-screenlight { animation: ch-screenlight 1.1s ease-in-out infinite; }
@keyframes ch-wave { 0%,100% { transform: scaleY(0.45) } 50% { transform: scaleY(1) } }
.ch-wave { animation: ch-wave 0.9s ease-in-out infinite; transform-origin: center; }
@media (prefers-reduced-motion: reduce) { .ch-buzz, .ch-wave, .ch-screenlight { animation: none } }
`;

export default function CallHomePreview() {
  const art = loadArt();
  return (
    <div className={`${display.variable} ch-canvas ch-ink`}>
      <style>{STYLES}</style>
      <StatusBar />
      <RingAct art={art} />
      <NoiseAct />
      <AnswerAct art={art} />
      <CodeWordAct art={art} />
      <SilenceAct art={art} />
      <ControlAct art={art} />
      <EaseAct />
      <OrderAct />
      <CloseAct art={art} />
    </div>
  );
}
