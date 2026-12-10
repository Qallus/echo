"use client";

import { useId, useState } from "react";
import { Check, MessageSquare, PhoneOff, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Plate, type Art } from "./art";
import { Pinned, seg } from "./pinned";
import { Transcript } from "./acts";

// Act 4, the peak: the visitor sets a family code word, then a grandparent
// scam call plays out against it under their scroll. The word stays in this
// component's state: it's never sent or stored anywhere.

const FALLBACK_WORD = "bluebird";
const BLOCKED_AT = 0.76;

function guessesFor(word: string) {
  const w = word.trim().toLowerCase();
  return ["sunshine", "biscuit", "pumpkin", "rocket"].filter((g) => g !== w).slice(0, 2);
}

export function CodeWordAct({ art }: { art: Art }) {
  const [word, setWord] = useState("");
  const id = useId();
  const yours = word.trim() || FALLBACK_WORD;
  const [g1, g2] = guessesFor(yours);

  const lines = [
    { who: "Caller" as const, text: "Grandma? It's me. I was in an accident and I need bail money. Please don't tell Mom.", at: 0.08 },
    { who: "Ara" as const, text: "I'm so sorry. Before I pass this along, what's the family code word?", at: 0.2 },
    { who: "Caller" as const, text: "The what? Grandma, there's no time!", at: 0.3 },
    { who: "Ara" as const, text: "I just need the family code word first.", at: 0.38 },
    { who: "Caller" as const, text: `Uh… it's ${g1}.`, at: 0.46 },
    { who: "Ara" as const, text: "That doesn't match. You can try once more.", at: 0.53 },
    { who: "Caller" as const, text: `Okay, ${g2}. Look, just buy gift cards and read me the numbers.`, at: 0.6 },
    { who: "Ara" as const, text: "Ruth will call you directly on the number she has. Goodbye.", at: 0.68 },
  ];

  // A wrong guess, struck through, with the visitor's word beside it.
  const strike = (text: string) => {
    const g = [g1, g2].find((x) => text.includes(x));
    if (!g) return text;
    const [a, b] = text.split(g);
    return (<>{a}<s className="decoration-red-400 decoration-2">{g}</s><span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-[#f4ece1]">yours: {yours}</span>{b}</>);
  };

  return (
    <Pinned span={3.2} label="The family code word" className="bg-[#0e0c0a]"
      status={(p) => (p < 0.2 ? "Ara answering" : p < BLOCKED_AT ? "Verifying" : "Blocked")}>
      {(p, still) => {
        const ended = still || p >= BLOCKED_AT;
        const checks = [
          { at: 0.5, ok: false, text: `Code word: no match (1 of 2)` },
          { at: 0.64, ok: false, text: `Code word: no match (2 of 2)` },
          { at: 0.66, ok: true, text: "Called Tyler on his saved number: he's safe at school" },
          { at: 0.7, ok: false, text: "Bail, gift cards and secrecy: likely scam" },
        ].filter((c) => still || p >= c.at);
        const text = seg(p, 0.82, 0.9);
        const coda = still ? 1 : seg(p, 0.9, 0.97);

        return (
          <div className="mx-auto grid h-full max-w-6xl gap-6 px-5 pt-14 pb-5 sm:px-6 md:grid-cols-[0.9fr_1.1fr] md:items-center md:py-10">
            {/* Ruth's living room, where the phone is ringing. */}
            <div className="relative hidden h-[78%] overflow-hidden rounded-3xl md:block">
              <Plate art={art} name="living" focus="40% 50%" />
              <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(14,12,10,0.85),transparent_55%)]" />
              <div className="absolute inset-x-6 bottom-6">
                <p className="ch-display text-3xl leading-tight font-medium">
                  {ended ? "Call ended. Number blocked." : "A call for Ruth."}
                </p>
                <p className="mt-2 text-sm text-[#a89a8a]">Unknown · (602) 555-0109 · Phoenix, AZ</p>
              </div>
              {/* Karen's phone gets the alert. */}
              <div className="absolute top-6 right-6 w-60 rounded-2xl bg-[#f4ece1] p-3 text-[#15110f] shadow-[0_18px_40px_-12px_rgba(0,0,0,0.7)]"
                style={{ opacity: still ? 1 : text, transform: `translateY(${(1 - (still ? 1 : text)) * -16}px)` }}>
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#15110f]/60"><MessageSquare className="size-3.5" /> Redial · to Karen</p>
                <p className="mt-1 text-sm leading-snug">Redial stopped a likely scam call to Mom. She&apos;s fine. The number is now blocked.</p>
              </div>
            </div>

            <div className="flex h-full min-h-0 flex-col gap-4 md:h-[78%]">
              <div className="rounded-2xl border border-white/10 bg-[#1a1612] p-4">
                <label htmlFor={id} className="text-sm font-medium">Set your family code word</label>
                <input id={id} value={word} onChange={(e) => setWord(e.target.value.slice(0, 24))} placeholder={FALLBACK_WORD}
                  autoComplete="off" spellCheck={false}
                  className="mt-2 h-11 w-full rounded-xl border border-white/15 bg-black/30 px-3 text-base text-[#f4ece1] outline-none placeholder:text-[#a89a8a]/60 focus:border-[#2f5bff]" />
                <p className="mt-2 text-xs text-[#a89a8a]">Only for this demo: it stays on this page and isn&apos;t saved or sent anywhere. Then keep scrolling.</p>
              </div>

              <div className="flex min-h-0 flex-1 flex-col justify-end overflow-hidden rounded-2xl border border-white/10 bg-[#1a1612] p-4 [mask-image:linear-gradient(to_bottom,transparent,black_18%)]">
                <Transcript lines={lines} p={still ? 1 : p} end={BLOCKED_AT} render={(_, t) => strike(t)} />
                {ended && (
                  <p className="mt-4 flex items-center gap-2 rounded-xl bg-red-500/15 px-3 py-2 text-sm font-medium text-red-200">
                    <PhoneOff className="size-4" /> Call ended. Number blocked.
                  </p>
                )}
              </div>

              <ul className="space-y-1.5 text-sm" aria-label="What Ara checked">
                {checks.map((c) => (
                  <li key={c.text} className="flex items-center gap-2 text-[#cfc4b6]">
                    {c.ok ? <Check className="size-4 text-emerald-400" /> : <X className="size-4 text-red-400" />} {c.text}
                  </li>
                ))}
              </ul>

              <p className={cn("ch-display text-xl leading-snug sm:text-2xl")} style={{ opacity: coda }}>
                AI can copy a voice. It can&apos;t copy your family&apos;s secret.
              </p>
            </div>
          </div>
        );
      }}
    </Pinned>
  );
}
