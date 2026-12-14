"use client";

import { useState } from "react";
import { AudioLines, Ear, MessageSquareText, PhoneForwarded, ShieldCheck, UserRound } from "lucide-react";
import { FEATURES } from "@/lib/redial/features";
import { cn } from "@/lib/utils";
import { ease, onStage, onto, stage, useBox, type Box } from "./answer-scene";
import { LAPTOP, LaptopScreen } from "./laptop-screen";
import { Plate, type Art } from "./art";
import { Pinned, seg, useReducedMotion } from "./pinned";

// Acts 5 and 6 share Ruth's home office at dusk, in three photographs cut from
// one: the room with her desk and phone (office-room, the phone made on a
// green screen and cleaned to black), Ruth at the desk (office-ruth), and a
// trailing plant close to the camera (office-plant). Each moves at its own
// rate, so the room has depth.

const RUTH = { x: 0.44, y: 0.6 }; // where the camera drifts toward
// The phone's screen on the desk (it lies sideways): top left, top right,
// bottom right, bottom left, as fractions of the image.
const DESK_PHONE = [[0.5974, 0.785], [0.6743, 0.8327], [0.6393, 0.8595], [0.5651, 0.8085]] as const;
const LOCK = { w: 320, h: 148 };
// The laptop's lid as measured (the black glass and its bezel), and the
// screen inside it, found by insetting the lid.
const LID = [[0.4926, 0.4007], [0.5985, 0.4085], [0.5908, 0.5562], [0.4809, 0.5379]] as const;
function inLid(u: number, v: number) {
  const [a, b, c, d] = LID;
  const top = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], bot = [d[0] + (c[0] - d[0]) * u, d[1] + (c[1] - d[1]) * u];
  return [top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v];
}
const SCREEN = [inLid(0.025, 0.035), inLid(0.975, 0.035), inLid(0.975, 0.93), inLid(0.025, 0.93)];
const LAP = { x: SCREEN.reduce((a, q) => a + q[0], 0) / 4, y: SCREEN.reduce((a, q) => a + q[1], 0) / 4 };
const roomScale = (k: number) => 1.03 + 0.07 * k;

function Office({ art, box, k, blur = 0, phone, screen }: { art: Art; box: Box; k: number; blur?: number; phone?: React.ReactNode; screen?: React.ReactNode }) {
  const s = stage(box, 0.56); // on phones: Ruth and her phone both in view
  const quad = DESK_PHONE.map(([x, y]) => [x * s.W, y * s.H]);
  const f = blur ? `blur(${blur}px)` : undefined;
  return (
    <>
      <div className="absolute will-change-transform" style={{ ...onStage(s, roomScale(k), RUTH), filter: f }}>
        <Plate art={art} name="office-room" eager />
      </div>
      {/* The screens stay sharp while the photo blurs. */}
      {(phone || screen) && (
        <div className="absolute will-change-transform" style={onStage(s, roomScale(k), RUTH)}>
          {phone && (
            <div aria-hidden className="absolute top-0 left-0 overflow-hidden" style={{ width: LOCK.w, height: LOCK.h, transformOrigin: "0 0", transform: onto(LOCK.w, LOCK.h, quad), borderRadius: 14 }}>
              {phone}
            </div>
          )}
          {screen && (
            <div aria-hidden className="absolute top-0 left-0 overflow-hidden" style={{ width: LAPTOP.w, height: LAPTOP.h, transformOrigin: "0 0", transform: onto(LAPTOP.w, LAPTOP.h, SCREEN.map(([x, y]) => [x * s.W, y * s.H])), borderRadius: 6 }}>
              {screen}
            </div>
          )}
        </div>
      )}
      <div className="absolute will-change-transform" style={{ ...onStage(s, 1.03 + 0.11 * k, RUTH), filter: f }}>
        <Plate art={art} name="office-ruth" eager />
      </div>
      <div className="pointer-events-none absolute will-change-transform" style={{ ...onStage(s, 1.06 + 0.3 * k, { x: 1, y: 0.2 }), filter: `blur(${2 + blur}px)` }}>
        <Plate art={art} name="office-plant" eager />
      </div>
    </>
  );
}

// ------------------------------------------------------------- 5 Silence --
// The scam call from act 4, from Ruth's side. She's writing at her desk. Her
// laptop shows the Redial dashboard, and the camera moves in to it: Redial is
// on the call, and the transcript arrives live. The call ends, the camera
// pulls back, and a quiet note lights her phone. It never rang.
// Then, in the same room (no second copy of the photo): her words fade, the
// photo blurs and darkens, and act 6's live controls come up over it.
const SILENCE_END = 0.6; // of the scroll: Ruth's scene, then the controls
export function SilenceAct({ art }: { art: Art }) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <Pinned span={4} label="Her phone never rang" className="ch-canvas"
      status={(p) => { const q = p / SILENCE_END; return q > 1 || (q > 0.24 && q < 0.57) ? "Redial answering" : "Quiet"; }}>
      {(p, still) => <SilenceStage art={art} p={still ? 0.95 * SILENCE_END : p} still={still} picked={picked} pick={setPicked} />}
    </Pinned>
  );
}

function SilenceStage({ art, p: raw, still, picked, pick }: { art: Art; p: number; still: boolean; picked: number | null; pick: (i: number) => void }) {
  const [ref, box] = useBox();
  const p = Math.min(1, raw / SILENCE_END);
  const out = still ? 0 : seg(raw, 0.6, 0.65); // her words fade
  const dim = still ? 0 : seg(raw, 0.63, 0.72); // the photo blurs and darkens
  const cp = still ? 0 : seg(raw, 0.7, 1); // the controls' own scroll
  const power = still ? 1 : seg(p, 0.06, 0.14); // the laptop wakes
  const e = still ? 0 : ease(seg(p, 0.12, 0.3)) - ease(seg(p, 0.62, 0.76)); // camera in, then out
  const t = still ? 1 : seg(p, 0.24, 0.56);
  const ended = still || p >= 0.57;
  const lit = still ? 1 : seg(p, 0.74, 0.8);
  const line = still ? 1 : seg(p, 0.02, 0.1) * (1 - seg(p, 0.12, 0.2)) + seg(p, 0.78, 0.86);
  const more = still ? 1 : seg(p, 0.84, 0.92);

  // The camera: scale toward the laptop and bring it to the middle.
  let cam = "none";
  if (box && e > 0) {
    const s = stage(box, 0.56), r = roomScale(p);
    const Lx = s.x + s.W * (RUTH.x + (LAP.x - RUTH.x) * r), Ly = s.y + s.H * (RUTH.y + (LAP.y - RUTH.y) * r);
    const bw = (SCREEN[1][0] - SCREEN[0][0]) * s.W * r, bh = (SCREEN[3][1] - SCREEN[0][1]) * s.H * r;
    const zMax = Math.min(3.2, (box.w * 0.8) / bw, (box.h * 0.6) / bh);
    const z = 1 + (zMax - 1) * e;
    const tx = Lx * (1 - z) + (box.w / 2 - Lx) * e, ty = Ly * (1 - z) + (box.h * 0.53 - Ly) * e;
    cam = `translate(${tx}px, ${ty}px) scale(${z})`;
  }

  return (
    <div ref={ref} className="absolute inset-0 overflow-hidden" style={{ opacity: still ? 1 : seg(p, 0, 0.1) }}>
      {box && (
        <div className="absolute inset-0 will-change-transform" style={{ transform: cam, transformOrigin: "0 0" }}>
          <Office art={art} box={box} k={p} blur={1.5 * e + 6 * dim}
            screen={<div className="h-full" style={{ opacity: power * (1 - dim) }}><LaptopScreen t={t} ended={ended} /></div>}
            phone={
              <div className="flex h-full items-center gap-3 bg-black px-4 text-white" style={{ opacity: lit * (1 - dim) }}>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white text-black"><AudioLines className="size-5" /></span>
                <span className="min-w-0 leading-tight">
                  <span className="block text-[13px] font-semibold">Redial</span>
                  <span className="block text-[13px]">Redial ended a likely scam call. Katie knows you&apos;re safe.</span>
                </span>
              </div>
            } />
          {/* The light of the screens on the room. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 mix-blend-screen" style={{ opacity: 0.35 * power * (1 - dim), background: `radial-gradient(14% 16% at ${LAP.x * 100}% ${LAP.y * 100}%, rgb(210 225 255 / 0.5), transparent)` }} />
          <div aria-hidden className="pointer-events-none absolute inset-0 mix-blend-screen" style={{ opacity: 0.5 * lit * (1 - dim), background: "radial-gradient(18% 10% at 62% 82%, rgb(200 220 255 / 0.6), transparent)" }} />
        </div>
      )}
      <div className="absolute inset-x-0 top-0 h-1/2" style={{ opacity: 1 - e, background: "linear-gradient(to bottom, rgb(14 12 10 / 0.85), rgb(14 12 10 / 0.5) 45%, transparent)" }} />
      <div className="pointer-events-none absolute inset-0" style={{ opacity: dim, background: "linear-gradient(90deg, rgb(20 17 14 / 0.92) 30%, rgb(20 17 14 / 0.6))" }} />
      <div className="relative z-10 mx-auto flex h-full max-w-6xl flex-col px-5 pt-16 sm:px-6 md:pt-20" style={{ opacity: 1 - out }}>
        <p className="ch-display text-4xl font-medium sm:text-6xl" style={{ opacity: line, transform: `translateY(${(1 - line) * 16}px)` }}>
          Ruth&apos;s phone never rang.
        </p>
        <p className="mt-4 max-w-lg text-base ch-soft sm:text-lg" style={{ opacity: more, transform: `translateY(${(1 - more) * 12}px)` }}>
          Redial handled the scam call and told Katie. Ruth finds a quiet note when she&apos;s ready, and nothing to do.
        </p>
      </div>
      {cp > 0 && <div className="absolute inset-0 z-20"><ControlContent p={cp} picked={picked} pick={pick} /></div>}
    </div>
  );
}

// ------------------------------------------------------------- 6 Control --
const CONTROLS = [
  { key: "insider", icon: Ear, line: "Caller: \"…and we'd need it by Friday.\"", say: "You're listening. The caller can't hear you.", more: ["Hear the live call from the app or the web", "Your microphone isn't sent"] },
  { key: "audible", icon: MessageSquareText, line: "Redial: \"Would Monday work for you?\"", say: "You typed: \"Ask if Monday works instead.\"", more: ["Type a direction while Redial talks", "Redial says it in its own words"] },
  { key: "gavel", icon: UserRound, line: "You: \"Hi, it's Ruth. Monday's perfect.\"", say: "Redial steps out. You're talking to the caller now.", more: ["One tap, same call, no callback", "The caller stays on the line"] },
  { key: "directory", icon: PhoneForwarded, line: "Redial: \"I'll put you through to Mike now.\"", say: "Redial connects the caller to Mike's line.", more: ["Send the caller to a saved person or number", "Only people you've approved"] },
] as const;

// With reduced motion the acts are still pictures, so act 6 stands on its own.
export function ControlAct({ art }: { art: Art }) {
  const [picked, setPicked] = useState<number | null>(null);
  const reduced = useReducedMotion();
  if (!reduced) return null;
  return (
    <Pinned span={1.6} label="You're in control" status="Redial answering" className="ch-canvas2">
      {(p, still) => <ControlStage art={art} p={still ? 1 : p} picked={picked} pick={setPicked} />}
    </Pinned>
  );
}

function ControlStage({ art, p, picked, pick }: { art: Art; p: number; picked: number | null; pick: (i: number) => void }) {
  const [ref, box] = useBox();
  return (
    <div ref={ref} className="absolute inset-0 overflow-hidden">
      {box && <Office art={art} box={box} k={0.6 + 0.4 * p} blur={6} />}
      <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgb(20 17 14 / 0.92) 30%, rgb(20 17 14 / 0.55))" }} />
      <ControlContent p={p} picked={picked} pick={pick} />
    </div>
  );
}

function ControlContent({ p, picked, pick }: { p: number; picked: number | null; pick: (i: number) => void }) {
  // Scrolling walks through the four controls until the visitor picks one.
  const auto = Math.min(CONTROLS.length - 1, Math.floor(seg(p, 0.3, 0.92) * CONTROLS.length));
  const on = picked ?? auto;
  const c = CONTROLS[on];
  const f = FEATURES[c.key];
  const panel = seg(p, 0.12, 0.3);
  return (
    <div className="relative mx-auto grid h-full max-w-6xl content-center gap-6 px-5 sm:px-6 ch-cols-2 md:items-center md:gap-10">
      <div className="pt-12 md:pt-0">
        <h2 className="ch-display text-3xl leading-tight font-medium sm:text-5xl">Step in whenever you want.</h2>
        <p className="mt-3 max-w-md ch-soft sm:text-lg">Every call Redial takes is live on your phone and on the web. Listen, guide it, take over or pass it on. Try it.</p>
        <div className="mt-6 grid grid-cols-2 gap-2 sm:max-w-md" role="group" aria-label="Live call controls">
          {CONTROLS.map((x, i) => {
            const Icon = x.icon;
            const t = seg(p, 0.02 + i * 0.05, 0.12 + i * 0.05);
            return (
              <button key={x.key} type="button" aria-pressed={on === i} onClick={() => pick(i)}
                className={cn("flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors",
                  on === i ? "ch-btn-on" : "border-white/10 ch-btn-off")}
                style={{ opacity: t, transform: `translateX(${(1 - t) * -24}px)` }}>
                <Icon className="size-4 shrink-0" /> {FEATURES[x.key].action}
              </button>
            );
          })}
        </div>
      </div>
      <div className="rounded-3xl border border-white/10 bg-black/45 p-5 backdrop-blur-md sm:p-6" aria-live="polite"
        style={{ opacity: panel, transform: `translateY(${(1 - panel) * 30}px)` }}>
        <div className="flex items-center gap-2 text-xs ch-soft">
          <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:hidden" /><span className="relative inline-flex size-2 rounded-full bg-emerald-400" /></span>
          Redial is on a call · 1:42
        </div>
        <p className="mt-4 text-xl font-medium sm:text-2xl">{f.action}</p>
        <p className="mt-1 ch-soft">{f.detail}</p>
        <div key={c.key} className="mt-4 rounded-xl border border-white/10 bg-black/30 p-4 text-sm ch-fade-in">
          <p className="ch-ink2">{c.line}</p>
          <p className="mt-2 text-xs ch-soft">{c.say}</p>
        </div>
        <ul className="mt-4 space-y-1.5 text-sm">
          {c.more.map((m) => (
            <li key={m} className="flex items-center gap-2 ch-ink2"><ShieldCheck className="size-4 shrink-0 text-emerald-400" />{m}</li>
          ))}
        </ul>
        <div className="mt-5 flex gap-1.5" aria-hidden>
          {CONTROLS.map((x, i) => <span key={x.key} className={cn("h-1 flex-1 rounded-full", i === on ? "bg-white/80" : "bg-white/15")} />)}
        </div>
      </div>
    </div>
  );
}
