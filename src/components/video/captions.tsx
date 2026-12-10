"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Captions as CaptionsIcon } from "lucide-react";
import { useLocalParticipant, useRoomContext } from "@livekit/components-react";
import { RoomEvent, type Participant } from "livekit-client";

// Live captions. Each person's browser captions only their own microphone
// (the browser's speech recognition, like dictation), so every line carries
// the right name, and shares the lines with the room over LiveKit's data
// channel. Anyone can turn captions on or off for the whole room; people who
// join later are told the current state. Nothing is captioned while someone's
// mic is muted. Mirror (the host's AI helper) reads the same lines.

export type CaptionLine = { id: string; who: string; identity: string; text: string; final: boolean; at: number };
type Msg = { type: "line"; line: CaptionLine } | { type: "state"; on: boolean; by: string };

const TOPIC = "captions";
const enc = new TextEncoder();
const dec = new TextDecoder();

type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
};
const speechCtor = () => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

type Ctx = { on: boolean; lines: CaptionLine[]; toggle: () => void; supported: boolean; notice: string | null };
const CaptionsContext = createContext<Ctx>({ on: false, lines: [], toggle: () => {}, supported: false, notice: null });
export const useCaptions = () => useContext(CaptionsContext);

export function CaptionsProvider({ children }: { children: React.ReactNode }) {
  const room = useRoomContext();
  const { isMicrophoneEnabled } = useLocalParticipant();
  const [on, setOn] = useState(false);
  const [lines, setLines] = useState<CaptionLine[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [supported] = useState(() => Boolean(speechCtor()));
  const onRef = useRef(on);
  useEffect(() => { onRef.current = on; }, [on]);

  const add = useCallback((line: CaptionLine) => setLines((all) => {
    const rest = all.filter((l) => l.id !== line.id);
    return [...rest, line].slice(-200);
  }), []);

  const send = useCallback((msg: Msg, to?: string[]) => {
    void room.localParticipant.publishData(enc.encode(JSON.stringify(msg)), { reliable: true, topic: TOPIC, destinationIdentities: to }).catch(() => {});
  }, [room]);

  // Messages from the room, and telling late joiners captions are on.
  useEffect(() => {
    const onData = (payload: Uint8Array, from?: Participant, _kind?: unknown, topic?: string) => {
      if (topic !== TOPIC || !from) return;
      try {
        const msg = JSON.parse(dec.decode(payload)) as Msg;
        if (msg.type === "line" && typeof msg.line?.text === "string") {
          // The name and identity come from LiveKit, not the message.
          add({ ...msg.line, text: msg.line.text.slice(0, 500), who: from.name || from.identity, identity: from.identity });
        } else if (msg.type === "state") {
          setOn(Boolean(msg.on));
          setNotice(`${from.name || "Someone"} turned captions ${msg.on ? "on" : "off"}.`);
        }
      } catch { /* not ours */ }
    };
    const onJoin = (p: Participant) => { if (onRef.current) send({ type: "state", on: true, by: room.localParticipant.name ?? "" }, [p.identity]); };
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantConnected, onJoin);
    return () => { room.off(RoomEvent.DataReceived, onData); room.off(RoomEvent.ParticipantConnected, onJoin); };
  }, [room, add, send]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  // This person's own mic, while captions are on and the mic isn't muted.
  useEffect(() => {
    const Ctor = speechCtor();
    if (!on || !isMicrophoneEnabled || !Ctor) return;
    let stopped = false;
    let rec: Recognition | null = null;
    let lastSent = 0;
    let startedAt = Date.now();
    const me = room.localParticipant;
    const begin = () => {
      const r = new Ctor();
      r.lang = navigator.language || "en-US";
      r.continuous = true;
      r.interimResults = true;
      r.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          const text = res[0]?.transcript.trim();
          if (!text) continue;
          const line: CaptionLine = { id: `${me.identity}-${startedAt}-${i}`, who: me.name || "You", identity: me.identity, text, final: res.isFinal, at: Date.now() };
          add(line);
          // Interim words go out a few times a second; finished lines always.
          if (res.isFinal || Date.now() - lastSent > 400) { lastSent = Date.now(); send({ type: "line", line }); }
        }
      };
      // Chrome ends recognition after a pause; keep it going while captions are on.
      r.onend = () => { if (!stopped) setTimeout(() => { if (!stopped) { startedAt = Date.now(); begin(); } }, 250); };
      r.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { stopped = true; setNotice("Your browser blocked captions for your mic."); } };
      rec = r;
      try { r.start(); } catch { /* already running */ }
    };
    begin();
    return () => { stopped = true; rec?.abort(); };
  }, [on, isMicrophoneEnabled, room, add, send]);

  const toggle = useCallback(() => {
    const next = !onRef.current;
    setOn(next);
    send({ type: "state", on: next, by: room.localParticipant.name ?? "" });
  }, [room, send]);

  return <CaptionsContext.Provider value={{ on, lines, toggle, supported, notice }}>{children}</CaptionsContext.Provider>;
}

/** The CC button for the room's toolbar. */
export function CaptionsButton() {
  const { on, toggle } = useCaptions();
  return (
    <button type="button" onClick={toggle} aria-pressed={on} title={on ? "Turn captions off for everyone" : "Turn on live captions for everyone"}
      className={on ? "lk-button !bg-white !text-black" : "lk-button"}>
      <CaptionsIcon className="size-4" /> Captions
    </button>
  );
}

/** The last few lines over the bottom of the video. */
export function CaptionsOverlay() {
  const { on, lines, supported, notice } = useCaptions();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  const recent = on ? lines.filter((l) => now - l.at < 8000).slice(-3) : [];
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-20 z-10 flex flex-col items-center gap-1 px-4">
      {notice && <div className="rounded-md bg-black/70 px-3 py-1 text-xs text-white">{notice}</div>}
      {on && !supported && <div className="rounded-md bg-black/70 px-3 py-1 text-xs text-white">This browser can&apos;t caption your mic. Others&apos; captions still show.</div>}
      {recent.map((l) => (
        <div key={l.id} className="max-w-3xl rounded-md bg-black/75 px-3 py-1.5 text-sm text-white">
          <span className="font-semibold">{l.who}: </span>{l.text}
        </div>
      ))}
    </div>
  );
}
