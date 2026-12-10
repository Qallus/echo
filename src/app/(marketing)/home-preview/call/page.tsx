import fs from "node:fs";
import path from "node:path";
import { Fraunces } from "next/font/google";
import { ART, type Art } from "@/components/marketing/call-home/art";
import { AnswerAct, CloseAct, ControlAct, EaseAct, NoiseAct, OrderAct, RingAct, SilenceAct } from "@/components/marketing/call-home/acts";
import { CodeWordAct } from "@/components/marketing/call-home/code-word";
import { StatusBar } from "@/components/marketing/call-home/status-bar";

// Homepage option: the whole page is one phone call, played out under the
// visitor's scroll, from first ring to "her phone never rang". Script:
// .claude/skills/scroll-craft/redial_scrollcraft_script.md. Not indexed.
export const metadata = {
  title: "Redial · Your phone rings. Ara answers first.",
  robots: { index: false, follow: false },
};

const display = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap" });

// Which photographs exist yet (each act has a painted stand-in until then).
function loadArt(): Art {
  const dir = path.join(process.cwd(), "public/marketing/call-home");
  return Object.fromEntries(ART.map((n) => [n, fs.existsSync(path.join(dir, `${n}.webp`))]));
}

const STYLES = `
.ch-display { font-family: var(--font-fraunces), Georgia, serif; letter-spacing: -0.015em; }
@keyframes ch-buzz { 0%,100% { translate: 0 0 } 25% { translate: -2px 0 } 75% { translate: 2px 0 } }
.ch-buzz { animation: ch-buzz 0.12s linear infinite; }
@keyframes ch-wave { 0%,100% { transform: scaleY(0.45) } 50% { transform: scaleY(1) } }
.ch-wave { animation: ch-wave 0.9s ease-in-out infinite; transform-origin: center; }
@media (prefers-reduced-motion: reduce) { .ch-buzz, .ch-wave { animation: none } }
`;

export default function CallHomePreview() {
  const art = loadArt();
  return (
    <div className={`${display.variable} bg-[#0e0c0a] text-[#f4ece1]`}>
      <style>{STYLES}</style>
      <StatusBar />
      <RingAct art={art} />
      <NoiseAct />
      <AnswerAct />
      <CodeWordAct art={art} />
      <SilenceAct art={art} />
      <ControlAct />
      <EaseAct />
      <OrderAct />
      <CloseAct art={art} />
    </div>
  );
}
