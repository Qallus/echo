"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useIsRecording, useRoomContext } from "@livekit/components-react";
import { RoomEvent, type Participant } from "livekit-client";
import { Circle, Square } from "lucide-react";
import { saveSpeakerTurns, startRecording, stopRecording, type SpeakerTurn } from "@/lib/video/actions";

// Recording inside the room: the badge everyone sees, the host's Record /
// Stop button, and (for members) a log of who was talking when, which puts
// real names on the transcript afterwards.

export function RecordingBadge() {
  const recording = useIsRecording();
  if (!recording) return null;
  return (
    <span className="pointer-events-none flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-xs font-semibold text-white shadow">
      <span className="size-2 animate-pulse rounded-full bg-white" /> Recording
    </span>
  );
}

/** Record / Stop for whoever runs the meeting. With record "auto" it starts on its own. */
export function RecordButton({ meetingId, auto }: { meetingId: string; auto: boolean }) {
  const recording = useIsRecording();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const tried = useRef(false);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { setMsg(null); const r = await fn(); if (!r.ok) setMsg(r.error ?? "Something went wrong."); });

  useEffect(() => {
    if (!auto || recording || tried.current) return;
    tried.current = true;
    start(async () => { const r = await startRecording(meetingId); if (!r.ok) setMsg(r.error); });
  }, [auto, recording, meetingId]);

  return (
    <div className="flex items-center gap-2">
      {msg && <span className="max-w-64 rounded bg-black/70 px-2 py-1 text-xs text-red-300">{msg}</span>}
      {recording
        ? <button className="lk-button" disabled={pending} onClick={() => confirm("Stop recording? The transcript and summary follow in a few minutes.") && run(() => stopRecording(meetingId))}><Square className="size-4" /> Stop recording</button>
        : <button className="lk-button" disabled={pending} onClick={() => confirm("Start recording? Everyone in the meeting will see a Recording badge.") && run(() => startRecording(meetingId))}><Circle className="size-4 fill-red-500 text-red-500" /> {pending ? "Starting…" : "Record"}</button>}
    </div>
  );
}

/** While recording, notes when each person starts and stops talking, and saves it every few seconds. */
export function SpeakerLog({ meetingId }: { meetingId: string }) {
  const room = useRoomContext();
  const recording = useIsRecording();
  const open = useRef(new Map<string, number>());
  const done = useRef<SpeakerTurn[]>([]);

  useEffect(() => {
    if (!recording) return;
    const opened = open.current, closed = done.current;
    const onChange = (speakers: Participant[]) => {
      const now = Date.now();
      const talking = new Set(speakers.map((p) => p.identity));
      for (const id of talking) if (!opened.has(id)) opened.set(id, now);
      for (const [id, since] of opened) if (!talking.has(id)) { closed.push({ identity: id, start: since, end: now }); opened.delete(id); }
    };
    const flush = () => { if (closed.length) void saveSpeakerTurns(meetingId, closed.splice(0)); };
    room.on(RoomEvent.ActiveSpeakersChanged, onChange);
    const t = setInterval(flush, 8000);
    return () => {
      room.off(RoomEvent.ActiveSpeakersChanged, onChange);
      clearInterval(t);
      const now = Date.now();
      for (const [id, since] of opened) closed.push({ identity: id, start: since, end: now });
      opened.clear();
      flush();
    };
  }, [recording, room, meetingId]);
  return null;
}
