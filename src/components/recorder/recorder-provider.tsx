"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { RecordingSource, Workspace } from "@/lib/types";
import { extensionFor, pickMimeType, readRms, startCapture, type Capture, type CaptureMode } from "@/lib/recorder/media";
import { saveRecording } from "@/lib/recorder/save";
import { formatClock } from "@/lib/format";
import { requestTranscription } from "@/components/recording/transcribe";
import { RecordSheet, type SheetState } from "./record-sheet";
import { RecorderPanel } from "./recorder-panel";
import { SaveSheet, type SaveDetails } from "./save-sheet";
import { UploadDialog, UploadDropZone } from "./upload-dialog";

export type Note = { startSec: number; text: string; flag?: boolean };
// review: stopped, the audio waits in memory while the Save sheet is open.
export type Status = "idle" | "recording" | "paused" | "review" | "saving" | "failed";
// idea: started from "Record an idea" (saves as a Feature request by default).
export type Session = { source: RecordingSource; startedAt: string; idea?: boolean };

type Ctx = {
  workspaces: Workspace[];
  status: Status;
  session: Session | null;
  notes: Note[];
  elapsed: number;
  error: string | null;
  analyser: AnalyserNode | null;
  silent: boolean; // nothing heard for 15 seconds while recording
  pipSupported: boolean;
  inPip: boolean;
  openMenu: () => void;
  openStart: (source: RecordingSource, opts?: { idea?: boolean }) => void;
  openUpload: (files?: File[]) => void;
  /** Starts recording right away. Returns an error to show, or null. */
  begin: (source: RecordingSource, mode?: CaptureMode, opts?: { idea?: boolean }) => Promise<string | null>;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  addNote: (text: string) => void;
  flag: () => void;
  popOut: () => Promise<void>;
  save: (details: SaveDetails) => void;
  downloadAudio: () => void;
  discard: () => void;
};

const SILENCE_RMS = 0.0005; // below this the mic is hearing nothing at all
const SILENCE_MS = 15_000;

const RecorderContext = createContext<Ctx | null>(null);
export const useRecorder = () => {
  const ctx = useContext(RecorderContext);
  if (!ctx) throw new Error("useRecorder must be used inside RecorderProvider");
  return ctx;
};

type PipWindow = Window & typeof globalThis;
type DocumentPiP = { requestWindow: (o: { width: number; height: number }) => Promise<PipWindow> };
// Desktop browsers can also record a shared tab (Meet, Zoom or Teams in the browser).
export const canShareTab = () => typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getDisplayMedia) && !window.matchMedia("(pointer: coarse)").matches;
const documentPiP = () => (typeof window !== "undefined" ? (window as unknown as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture : undefined);

// Copies the app's styles into the pop-out window so the panel looks the same.
function adoptStyles(pip: PipWindow) {
  for (const sheet of [...document.styleSheets]) {
    try {
      const style = pip.document.createElement("style");
      style.textContent = [...sheet.cssRules].map((r) => r.cssText).join("\n");
      pip.document.head.appendChild(style);
    } catch {
      if (sheet.href) {
        const link = pip.document.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        pip.document.head.appendChild(link);
      }
    }
  }
  pip.document.documentElement.className = document.documentElement.className;
  pip.document.body.className = `${document.body.className} bg-background`;
}

export function RecorderProvider({ workspaces, userId, children }: { workspaces: Workspace[]; userId: string; children: React.ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("idle");
  const [session, setSession] = useState<Session | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [uploadFiles, setUploadFiles] = useState<File[] | null>(null);
  const [pip, setPip] = useState<PipWindow | null>(null);
  const [pipSupported, setPipSupported] = useState(false);
  const [silent, setSilent] = useState(false);

  const recorder = useRef<MediaRecorder | null>(null);
  const capture = useRef<Capture | null>(null);
  const chunks = useRef<Blob[]>([]);
  const blob = useRef<Blob | null>(null);
  const clock = useRef({ accumulated: 0, since: 0 }); // ms recorded before the current run, and when it started
  const notesRef = useRef<Note[]>([]);
  useEffect(() => { notesRef.current = notes; }, [notes]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection after hydration
  useEffect(() => setPipSupported(Boolean(documentPiP())), []);

  // Seconds recorded so far (excludes paused time). Reads refs only, so it's stable.
  const seconds = useCallback(() => (clock.current.accumulated + (clock.current.since ? Date.now() - clock.current.since : 0)) / 1000, []);

  // Timer
  useEffect(() => {
    if (status !== "recording") return;
    const t = setInterval(() => setElapsed(Math.floor(seconds())), 250);
    return () => clearInterval(t);
  }, [status, seconds]);

  // Silence watch: if the microphone hears nothing for SILENCE_MS (muted,
  // unplugged, or taken over by a phone call), warn in the panel and the tab
  // title. Interval rather than animation frames so it keeps running in a
  // background tab (browsers slow it to about once a second, which is enough).
  useEffect(() => {
    if (status !== "recording" || !analyser) return;
    const buf = new Float32Array(analyser.fftSize);
    let lastHeard = Date.now();
    const t = setInterval(() => {
      if (readRms(analyser, buf) > SILENCE_RMS) lastHeard = Date.now();
      setSilent(Date.now() - lastHeard > SILENCE_MS);
    }, 500);
    return () => { clearInterval(t); setSilent(false); };
  }, [status, analyser]);

  // The browser tab says a recording is live (with the time), so it shows
  // from other tabs; it warns when there's no sound, and goes back after.
  const baseTitle = useRef<string | null>(null);
  useEffect(() => {
    if (status !== "recording" && status !== "paused") {
      if (baseTitle.current !== null) { document.title = baseTitle.current; baseTitle.current = null; }
      return;
    }
    if (baseTitle.current === null) baseTitle.current = document.title;
    document.title = status === "recording" && silent ? "No sound · Echo is recording"
      : `${status === "paused" ? "❚❚ Paused" : "● Recording"} ${formatClock(elapsed)} · ${baseTitle.current}`;
  }, [status, elapsed, silent]);

  // Don't lose a recording to an accidental tab close.
  useEffect(() => {
    if (status === "idle") return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status]);

  const reset = useCallback(() => {
    capture.current?.stop();
    capture.current = null;
    recorder.current = null;
    chunks.current = [];
    blob.current = null;
    clock.current = { accumulated: 0, since: 0 };
    setAnalyser(null);
    setSession(null);
    setNotes([]);
    setElapsed(0);
    setError(null);
    setStatus("idle");
    pip?.close();
  }, [pip]);

  const save = useCallback(async (d: SaveDetails) => {
    if (!blob.current || !session) return;
    setStatus("saving");
    setError(null);
    try {
      const mime = blob.current.type;
      const id = await saveRecording({
        file: blob.current, fileName: `recording.${extensionFor(mime)}`, workspaceId: d.workspaceId, userId,
        title: d.title, source: session.source, durationSec: Math.round(seconds()), createdAt: session.startedAt,
        highlights: notesRef.current.map((n) => ({ startSec: n.startSec, text: n.flag && !n.text ? "Flagged moment" : n.text })),
        summaryTemplate: d.summaryTemplate, links: d.links,
      });
      await requestTranscription(id); // starts in the background; the page shows progress
      reset();
      router.push(`/recordings/${id}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the recording.");
      setStatus("failed");
    }
  }, [reset, router, userId, seconds, session]);

  const start = async (source: RecordingSource, mode: CaptureMode, idea = false) => {
    const mimeType = pickMimeType();
    if (!mimeType) throw new Error("This browser can't record audio. Try Chrome, Edge, Firefox or Safari.");
    const cap = await startCapture(mode); // throws on denied permission
    // 32 kbps Opus is clear for speech and keeps ~1h40m under the 25 MB transcription limit.
    const rec = new MediaRecorder(cap.stream, { mimeType, audioBitsPerSecond: 32_000 });
    chunks.current = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    rec.start(1000);
    capture.current = cap;
    recorder.current = rec;
    clock.current = { accumulated: 0, since: Date.now() };
    setAnalyser(cap.analyser);
    setSession({ source, startedAt: new Date().toISOString(), idea });
    setNotes([]);
    setElapsed(0);
    setStatus("recording");
  };

  const begin: Ctx["begin"] = async (source, mode = "mic", opts) => {
    if (status !== "idle") return "A recording is already running. Stop it to start another.";
    try {
      await start(source, mode, Boolean(opts?.idea));
      return null;
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      return name === "NotAllowedError" ? "Echo needs permission to use your microphone. Allow it in the browser's address bar, then try again."
        : name === "NotFoundError" ? "No microphone was found."
        : e instanceof Error ? e.message : "Couldn't start recording.";
    }
  };

  // Record buttons elsewhere in Echo. A meeting on a computer asks whether to
  // also record a shared tab; otherwise recording starts right away.
  const openStart = (source: RecordingSource, opts?: { idea?: boolean }) => {
    if (status !== "idle") return;
    if (source === "meeting" && !opts?.idea && canShareTab()) { setSheet({ view: "audio" }); return; }
    void begin(source, "mic", opts).then((err) => { if (err) setSheet({ view: "menu", error: err }); });
  };

  const pause = () => {
    if (recorder.current?.state !== "recording") return;
    recorder.current.pause();
    clock.current = { accumulated: clock.current.accumulated + Date.now() - clock.current.since, since: 0 };
    setStatus("paused");
  };
  const resume = () => {
    if (recorder.current?.state !== "paused") return;
    recorder.current.resume();
    clock.current.since = Date.now();
    setStatus("recording");
  };

  const stop = () => {
    const rec = recorder.current;
    const s = session;
    if (!rec || !s) return;
    if (clock.current.since) clock.current = { accumulated: clock.current.accumulated + Date.now() - clock.current.since, since: 0 };
    rec.onstop = () => {
      blob.current = new Blob(chunks.current, { type: rec.mimeType });
      capture.current?.stop();
      setAnalyser(null);
      setStatus("review");
      pip?.close();
    };
    rec.stop();
  };

  const addNote = (text: string) => {
    const clean = text.trim();
    if (clean) setNotes((n) => [...n, { startSec: Math.floor(seconds()), text: clean }]);
  };
  const flag = () => setNotes((n) => [...n, { startSec: Math.floor(seconds()), text: "", flag: true }]);

  const popOut = async () => {
    const api = documentPiP();
    if (!api || pip) return;
    const w = await api.requestWindow({ width: 400, height: 640 });
    adoptStyles(w);
    w.document.title = "Echo recorder";
    w.addEventListener("pagehide", () => setPip(null));
    setPip(w);
  };

  const downloadAudio = () => {
    if (!blob.current || !session) return;
    const url = URL.createObjectURL(blob.current);
    const a = Object.assign(document.createElement("a"), { href: url, download: `recording-${session.startedAt.slice(0, 16).replace(/[:T]/g, "-")}.${extensionFor(blob.current.type)}` });
    a.click();
    URL.revokeObjectURL(url);
  };

  const ctx: Ctx = {
    workspaces, status, session, notes, elapsed, error, analyser, silent, pipSupported, inPip: Boolean(pip),
    openMenu: () => setSheet({ view: "menu" }),
    openStart,
    openUpload: (files) => setUploadFiles(files ?? []),
    begin, pause, resume, stop, addNote, flag, popOut,
    save: (d) => void save(d),
    downloadAudio,
    discard: reset,
  };

  const live = status === "recording" || status === "paused";
  return (
    <RecorderContext.Provider value={ctx}>
      {children}
      {/* In Echo: the docked panel, or a "recording in the pop-out" pill while the pop-out is open. */}
      {live && <RecorderPanel />}
      {live && pip && createPortal(<RecorderPanel inPip />, pip.document.body)}
      <RecordSheet state={sheet} onChange={setSheet} />
      {session && <SaveSheet open={status === "review" || status === "saving" || status === "failed"} />}
      <UploadDialog files={uploadFiles} userId={userId} onClose={() => setUploadFiles(null)} />
      <UploadDropZone onFiles={setUploadFiles} />
    </RecorderContext.Provider>
  );
}
