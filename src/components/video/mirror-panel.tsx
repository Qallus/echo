"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Sparkles, X } from "lucide-react";
import { mirrorSuggest, type MirrorTip } from "@/lib/video/mirror";
import { useCaptions } from "./captions";

// Mirror for the host: a side panel over the meeting with AI suggestions
// from the live captions. Only the host sees it. While open (and captions
// are on) it asks for new suggestions every 15 seconds when there's
// something new said; "Suggest now" asks right away.

const KIND: Record<MirrorTip["kind"], string> = { say: "Say", answer: "Answer", info: "Info", caution: "Careful", follow_up: "Follow-up" };

export function MirrorButton({ meetingId }: { meetingId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={open ? "lk-button !bg-white !text-black" : "lk-button"} onClick={() => setOpen((o) => !o)} aria-pressed={open}>
        <Sparkles className="size-4" /> Mirror
      </button>
      {open && <MirrorPanel meetingId={meetingId} onClose={() => setOpen(false)} />}
    </>
  );
}

function MirrorPanel({ meetingId, onClose }: { meetingId: string; onClose: () => void }) {
  const { on, lines, toggle } = useCaptions();
  const [tips, setTips] = useState<(MirrorTip & { at: number })[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(0); // how many finished lines the last request saw
  const finals = lines.filter((l) => l.final);

  const ask = useCallback(async () => {
    if (busy || !finals.length) return;
    setBusy(true); setError(null);
    asked.current = finals.length;
    const r = await mirrorSuggest(meetingId, { lines: finals.slice(-60).map((l) => ({ who: l.who, text: l.text })), before: tips.map((t) => t.title) });
    if (r.error) setError(r.error);
    if (r.tips?.length) setTips((t) => [...r.tips!.map((x) => ({ ...x, at: Date.now() })), ...t].slice(0, 30));
    setBusy(false);
  }, [busy, finals, meetingId, tips]);

  const askRef = useRef(ask);
  useEffect(() => { askRef.current = ask; }, [ask]);
  useEffect(() => {
    const t = setInterval(() => { if (finals.length > asked.current) void askRef.current(); }, 15000);
    return () => clearInterval(t);
  }, [finals.length]);

  return (
    <aside className="pointer-events-auto absolute right-3 top-14 z-20 flex max-h-[calc(100%-9rem)] w-80 flex-col overflow-hidden rounded-lg border border-white/15 bg-neutral-950/95 text-sm text-white shadow-xl">
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
        <Sparkles className="size-4" /><span className="font-medium">Mirror</span>
        <span className="text-xs text-white/50">only you see this</span>
        <button type="button" className="ml-auto rounded p-1 hover:bg-white/10" onClick={onClose} aria-label="Close Mirror"><X className="size-4" /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {!on && (
          <div className="rounded-md bg-white/5 p-3 text-xs text-white/80">
            Mirror listens through live captions. <button type="button" className="underline" onClick={toggle}>Turn captions on</button> for everyone to start.
          </div>
        )}
        {on && !tips.length && !busy && <p className="text-xs text-white/60">Suggestions show up here as the conversation goes.</p>}
        {tips.map((t) => (
          <div key={`${t.at}-${t.title}`} className="rounded-md bg-white/5 p-2.5">
            <div className="flex items-center gap-2">
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-white/70">{KIND[t.kind]}</span>
              <span className="font-medium">{t.title}</span>
              <button type="button" className="ml-auto rounded p-1 text-white/60 hover:bg-white/10" onClick={() => void navigator.clipboard?.writeText(t.body)} aria-label="Copy"><Copy className="size-3.5" /></button>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-white/85">{t.body}</p>
          </div>
        ))}
        {error && <p className="text-xs text-red-300">{error}</p>}
      </div>
      <div className="border-t border-white/10 p-2">
        <button type="button" className="lk-button w-full justify-center" disabled={busy || !finals.length} onClick={() => void ask()}>
          {busy ? "Thinking…" : "Suggest now"}
        </button>
      </div>
    </aside>
  );
}
