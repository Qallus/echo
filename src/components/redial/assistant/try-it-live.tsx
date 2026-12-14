"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, Mic, PhoneOff, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

// "Try it live": talk with your own assistant from the browser, as a caller
// would. The browser joins the voice gateway the way a phone call does
// (Twilio's media-stream messages, μ-law audio at 8 kHz), so it sounds and
// behaves like a real call. Practice only: nothing is saved.

type Turn = { role: "caller" | "assistant"; text: string };
type Details = { caller_name?: string; purpose?: string; summary?: string; category?: string };
type State = "idle" | "connecting" | "live" | "ended" | "error";

export function TryItLive({ lineId, name }: { lineId: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}><AudioLines /> Try it live</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          {open && <Session lineId={lineId} name={name} />}
        </SheetContent>
      </Sheet>
    </>
  );
}

function Session({ lineId, name }: { lineId: string; name: string }) {
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [details, setDetails] = useState<Details | null>(null);
  const [talking, setTalking] = useState(false);
  const [left, setLeft] = useState(0);
  const [showDevices, setShowDevices] = useState(false);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [speakers, setSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [mic, setMic] = useState("");
  const [speaker, setSpeaker] = useState("");
  const call = useRef<Call | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => () => call.current?.hangUp(), []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns, details]);
  useEffect(() => {
    if (state !== "live") return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    const v = setInterval(() => setTalking(call.current?.speaking() ?? false), 200);
    return () => { clearInterval(t); clearInterval(v); };
  }, [state]);

  async function loadDevices() {
    const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? [];
    setMics(all.filter((d) => d.kind === "audioinput"));
    setSpeakers(all.filter((d) => d.kind === "audiooutput"));
  }

  async function start() {
    setError(null);
    setTurns([]);
    setDetails(null);
    setState("connecting");
    const res = await fetch("/api/redial/try-live", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lineId }) }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { url?: string; token?: string; seconds?: number; error?: string } | null;
    if (!res?.ok || !data?.url || !data.token) { setState("error"); setError(data?.error ?? "Couldn't start. Try again."); return; }
    try {
      call.current = await Call.start(data.url, data.token, { mic, speaker }, {
        onTurn: (t) => setTurns((x) => [...x, t]),
        onDetails: setDetails,
        onEnd: () => setState((s) => (s === "error" ? s : "ended")),
      });
      setLeft(data.seconds ?? 120);
      setState("live");
      loadDevices();
    } catch (e) {
      setState("error");
      setError(e instanceof DOMException && e.name === "NotAllowedError"
        ? "Redial needs your microphone. Allow it in your browser, then try again."
        : "Couldn't connect. Check your microphone and try again.");
    }
  }

  const live = state === "live" || state === "connecting";
  const status = state === "connecting" ? "Connecting…" : state === "live" ? (talking ? `${name} is talking` : "Listening…") : state === "ended" ? "Call ended" : "Ready when you are";

  return (
    <>
      <div className="flex items-start justify-between gap-3 border-b p-5 pr-12">
        <div>
          <SheetTitle className="text-lg">Try it live</SheetTitle>
          <SheetDescription>Talk with {name} the way a caller would. This is practice, so nothing is saved. Headphones work best.</SheetDescription>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-5">
        <div className="flex flex-col items-center gap-3 py-4">
          <span className={cn("flex size-28 items-center justify-center rounded-full bg-gradient-to-br from-zinc-800 via-zinc-900 to-black text-white shadow-lg transition-transform",
            talking && "scale-105 ring-4 ring-primary/30")}>
            <AudioLines className={cn("size-10", talking && "animate-pulse")} />
          </span>
          <p className="text-sm text-muted-foreground" aria-live="polite">{status}{state === "live" && left > 0 ? ` · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left` : ""}</p>
        </div>

        {turns.map((t, i) => (
          <div key={i} className={cn("max-w-[85%] rounded-2xl px-4 py-2.5 text-sm", t.role === "assistant" ? "rounded-tl-sm bg-muted" : "ml-auto rounded-tr-sm bg-foreground text-background")}>
            {t.text}
          </div>
        ))}
        {details && (
          <div className="space-y-1 rounded-2xl border p-4 text-sm">
            <p className="font-medium">What {name} would send you</p>
            {details.caller_name && <p><span className="text-muted-foreground">Caller:</span> {details.caller_name}</p>}
            {details.purpose && <p><span className="text-muted-foreground">Why:</span> {details.purpose}</p>}
            {details.summary && <p className="text-muted-foreground">{details.summary}</p>}
          </div>
        )}
        {error && <p className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
        <div ref={end} />
      </div>

      <div className="space-y-3 border-t p-4">
        {showDevices && (
          <div className="grid gap-3 text-sm">
            <div className="grid gap-1.5">
              <Label htmlFor="tl-mic" className="text-muted-foreground">Microphone</Label>
              <Pick id="tl-mic" label="Microphone" value={mic} onChange={setMic} disabled={live}
                options={[{ value: "", label: "System default" }, ...mics.filter((d) => d.deviceId && d.deviceId !== "default").map((d, i) => ({ value: d.deviceId, label: d.label || `Microphone ${i + 1}` }))]} />
              {live && <p className="text-xs text-muted-foreground">Change the microphone before you start a call.</p>}
            </div>
            {speakers.length > 0 && (
              <div className="grid gap-1.5">
                <Label htmlFor="tl-speaker" className="text-muted-foreground">Speaker</Label>
                <Pick id="tl-speaker" label="Speaker" value={speaker} onChange={(v) => { setSpeaker(v); call.current?.useSpeaker(v); }}
                  options={[{ value: "", label: "System default" }, ...speakers.filter((d) => d.deviceId && d.deviceId !== "default").map((d, i) => ({ value: d.deviceId, label: d.label || `Speaker ${i + 1}` }))]} />
              </div>
            )}
          </div>
        )}
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" aria-label="Microphone and speaker" onClick={() => { setShowDevices((v) => !v); loadDevices(); }}><Settings2 /></Button>
          {live ? (
            <Button size="lg" variant="destructive" className="h-12 flex-1 text-base" onClick={() => { call.current?.hangUp(); setState("ended"); }}><PhoneOff /> End call</Button>
          ) : (
            <Button size="lg" className="h-12 flex-1 text-base" onClick={start}><Mic /> {state === "ended" ? "Call again" : `Call ${name}`}</Button>
          )}
        </div>
      </div>
    </>
  );
}

// ---- Audio: the browser side of a Twilio-style media stream ----

const RATE = 8000;
const FRAME = 160; // 20 ms at 8 kHz, like Twilio

function muLawEncode(sample: number) {
  const s = Math.max(-1, Math.min(1, sample));
  let x = Math.round(Math.abs(s) * 32635) + 0x84;
  const sign = s < 0 ? 0x80 : 0;
  let exp = 7;
  for (let mask = 0x4000; (x & mask) === 0 && exp > 0; exp--, mask >>= 1);
  const mantissa = (x >> (exp + 3)) & 0x0f;
  x = ~(sign | (exp << 4) | mantissa) & 0xff;
  return x;
}
function muLawDecode(byte: number) {
  const u = ~byte & 0xff;
  const sign = u & 0x80, exp = (u >> 4) & 0x07, mantissa = u & 0x0f;
  const x = (((mantissa << 3) + 0x84) << exp) - 0x84;
  return (sign ? -x : x) / 32768;
}
const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

class Call {
  private playAt = 0;
  private sources = new Set<AudioBufferSourceNode>();
  private marks: { name: string; timer: ReturnType<typeof setTimeout> }[] = [];
  private closed = false;
  private constructor(private ws: WebSocket, private ctx: AudioContext, private stream: MediaStream, private streamSid: string) {}

  static async start(url: string, token: string, devices: { mic: string; speaker: string },
    on: { onTurn: (t: Turn) => void; onDetails: (d: Details) => void; onEnd: () => void }) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: devices.mic ? { exact: devices.mic } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const ctx = new AudioContext();
    await ctx.resume();
    const ws = new WebSocket(url);
    const streamSid = `MZ${crypto.randomUUID().replace(/-/g, "")}`;
    const call = new Call(ws, ctx, stream, streamSid);
    if (devices.speaker) call.useSpeaker(devices.speaker);
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("socket"));
    });
    ws.send(JSON.stringify({ event: "connected", protocol: "Call", version: "1.0.0" }));
    ws.send(JSON.stringify({ event: "start", streamSid, start: { streamSid, tracks: ["inbound"], customParameters: { token } } }));
    ws.onmessage = (e) => {
      let m: { event?: string; media?: { payload?: string }; mark?: { name?: string }; role?: Turn["role"]; text?: string; details?: Details };
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.event === "media" && m.media?.payload) call.play(m.media.payload);
      else if (m.event === "mark" && m.mark?.name) call.mark(m.mark.name);
      else if (m.event === "clear") call.clear();
      else if (m.event === "transcript" && m.text && m.role) on.onTurn({ role: m.role, text: m.text });
      else if (m.event === "details" && m.details) on.onDetails(m.details);
    };
    ws.onclose = () => { call.hangUp(); on.onEnd(); };
    call.listen();
    return call;
  }

  // Microphone -> 8 kHz μ-law frames -> the gateway.
  private listen() {
    const src = this.ctx.createMediaStreamSource(this.stream);
    const proc = this.ctx.createScriptProcessor(4096, 1, 1);
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    const step = this.ctx.sampleRate / RATE;
    let pos = 0;
    let out: number[] = [];
    proc.onaudioprocess = (e) => {
      if (this.closed) return;
      const input = e.inputBuffer.getChannelData(0);
      for (; pos < input.length; pos += step) {
        const i = Math.floor(pos), j = Math.min(input.length - 1, Math.floor(pos + step));
        let sum = 0;
        for (let k = i; k <= j; k++) sum += input[k];
        out.push(muLawEncode(sum / (j - i + 1)));
        if (out.length === FRAME) {
          if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ event: "media", streamSid: this.streamSid, media: { track: "inbound", payload: toB64(Uint8Array.from(out)) } }));
          out = [];
        }
      }
      pos -= input.length;
    };
    src.connect(proc);
    proc.connect(mute);
    mute.connect(this.ctx.destination);
  }

  private play(b64: string) {
    const bytes = fromB64(b64);
    const buf = this.ctx.createBuffer(1, bytes.length, RATE);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < bytes.length; i++) ch[i] = muLawDecode(bytes[i]);
    const node = this.ctx.createBufferSource();
    node.buffer = buf;
    node.connect(this.ctx.destination);
    const at = Math.max(this.ctx.currentTime + 0.05, this.playAt);
    node.start(at);
    this.playAt = at + buf.duration;
    this.sources.add(node);
    node.onended = () => this.sources.delete(node);
  }

  // Tell the gateway when everything before a mark has played (as Twilio does).
  private mark(name: string) {
    const wait = Math.max(0, (this.playAt - this.ctx.currentTime) * 1000);
    const timer = setTimeout(() => this.sendMark(name), wait);
    this.marks.push({ name, timer });
  }
  private sendMark(name: string) {
    const i = this.marks.findIndex((m) => m.name === name);
    if (i >= 0) this.marks.splice(i, 1);
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ event: "mark", streamSid: this.streamSid, mark: { name } }));
  }

  // The caller started talking: drop what hasn't played yet.
  private clear() {
    this.sources.forEach((s) => { try { s.stop(); } catch {} });
    this.sources.clear();
    this.playAt = this.ctx.currentTime;
    const pending = this.marks.splice(0);
    pending.forEach((m) => { clearTimeout(m.timer); this.sendMark(m.name); });
  }

  speaking() { return !this.closed && this.playAt > this.ctx.currentTime; }

  useSpeaker(id: string) {
    const c = this.ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    c.setSinkId?.(id).catch(() => {});
  }

  hangUp() {
    if (this.closed) return;
    this.closed = true;
    try { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ event: "stop", streamSid: this.streamSid })); } catch {}
    try { this.ws.close(); } catch {}
    this.stream.getTracks().forEach((t) => t.stop());
    this.marks.forEach((m) => clearTimeout(m.timer));
    this.ctx.close().catch(() => {});
  }
}
