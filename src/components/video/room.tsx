"use client";

import "@livekit/components-styles";
import "./redial-room.css";
import { useEffect, useRef, useState } from "react";
import { AudioLines } from "lucide-react";
import { cn } from "@/lib/utils";
import { preferredCamera, rememberCamera } from "./camera";
import { LiveKitRoom, PreJoin, VideoConference, useChat, useRoomContext } from "@livekit/components-react";
import { CaptionsButton, CaptionsOverlay, CaptionsProvider } from "./captions";
import { RecordingBadge } from "./recording";

// The pieces members and guests share: the device check (camera, mic, name)
// and the room itself (LiveKit's video grid, screen share, chat and devices).

export type Choices = { username: string; videoEnabled: boolean; audioEnabled: boolean; videoDeviceId: string; audioDeviceId: string };
export type Conn = { url: string; token: string };

/** The full-screen frame every video page sits in: Redial's dark room theme. */
export function RoomShell({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div data-lk-theme="default" data-redial-room className={cn("dark fixed inset-0 z-50 flex flex-col text-white", className)}>{children}</div>;
}

/** The equalizer mark and wordmark, as in the app's sidebar. */
export function RedialMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5" aria-label="Redial">
      <AudioLines className="size-5" />
      {!compact && <span className="text-sm font-semibold tracking-[0.2em]">REDIAL</span>}
    </span>
  );
}

/** Top bar: back or brand on the left, what this meeting is, actions on the right. */
export function RoomHeader({ lead, title, sub, live, children }: { lead?: React.ReactNode; title: string; sub?: React.ReactNode; live?: boolean; children?: React.ReactNode }) {
  return (
    <header className="flex items-center gap-2 border-b border-white/[0.06] bg-zinc-950/60 px-3 py-2 backdrop-blur sm:gap-3 sm:px-4">
      {lead}
      <span className="h-6 w-px shrink-0 bg-white/10 max-sm:hidden" />
      <div className="min-w-0 flex-1">
        <h1 className="flex items-center gap-2 truncate text-sm font-semibold">
          {live && <span className="flex shrink-0 items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-red-300 uppercase"><span className="size-1.5 animate-pulse rounded-full bg-red-400" />Live</span>}
          <span className="truncate">{title}</span>
        </h1>
        {sub && <p className="truncate text-xs text-white/55">{sub}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">{children}</div>
    </header>
  );
}

/** Device check: the camera preview on the left, the meeting on the right (stacked on phones). */
export function JoinScreen({ name, label = "Join meeting", onJoin, error, onDeviceError, aside, children }: {
  name: string; label?: string; onJoin: (c: Choices) => void; error: string | null; onDeviceError: () => void; aside?: React.ReactNode; children?: React.ReactNode;
}) {
  // Pick a real camera first (camera.ts), then show LiveKit's device check.
  const [camera, setCamera] = useState<string | undefined | null>(null);
  useEffect(() => { void preferredCamera().then(setCamera); }, []);
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto grid min-h-full w-full max-w-6xl content-start items-center gap-6 lg:content-center p-4 sm:p-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(18rem,1fr)] lg:gap-10 lg:p-10">
        <div className="min-w-0">
          {camera === null
            ? <div className="grid aspect-video place-items-center rounded-[1.25rem] bg-zinc-900 text-sm text-white/60 ring-1 ring-white/5">Finding your camera…</div>
            : <PreJoin defaults={{ username: name, videoEnabled: true, audioEnabled: true, ...(camera ? { videoDeviceId: camera } : {}) }} joinLabel={label} userLabel="Your name"
                onSubmit={(c) => { void rememberCamera((c as Choices).videoDeviceId); onJoin(c as Choices); }} onError={onDeviceError} />}
          {children}
          {error && <p role="alert" className="mt-3 text-center text-sm text-red-400">{error}</p>}
        </div>
        {aside && <aside className="min-w-0 lg:order-none">{aside}</aside>}
      </div>
    </div>
  );
}

/** The meeting's details beside the camera preview. */
export function MeetingCard({ eyebrow, title, rows, children }: { eyebrow?: React.ReactNode; title: string; rows: { icon: React.ElementType; text: React.ReactNode }[]; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/70 p-5 sm:p-6">
      {eyebrow && <div className="mb-3">{eyebrow}</div>}
      <h2 className="text-xl font-semibold tracking-tight text-balance sm:text-2xl">{title}</h2>
      <ul className="mt-4 space-y-2.5 text-sm text-white/70">
        {rows.map(({ icon: Icon, text }, i) => <li key={i} className="flex items-start gap-2.5"><Icon className="mt-0.5 size-4 shrink-0 text-white/45" /><span className="min-w-0">{text}</span></li>)}
      </ul>
      {children}
    </div>
  );
}

/** The live room. onLine is called once for each chat line this person sends; tools sit at the top right. */
export function VideoRoom({ conn, choices, onLeave, onError, onLine, tools, children }: {
  conn: Conn; choices: Choices | null; onLeave: () => void; onError: () => void; onLine: (text: string) => void; tools?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <LiveKitRoom
      className="relative min-h-0 flex-1"
      serverUrl={conn.url} token={conn.token} connect
      audio={choices?.audioEnabled ? { deviceId: choices.audioDeviceId || undefined } : false}
      video={choices?.videoEnabled ? { deviceId: choices.videoDeviceId || undefined } : false}
      onDisconnected={onLeave}
      onError={onError}
    >
      <CaptionsProvider>
        <VideoConference />
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-3">
          <RecordingBadge />
          <div className="pointer-events-auto ml-auto flex items-center gap-2"><CaptionsButton />{tools}</div>
        </div>
        <CaptionsOverlay />
        <KeepChat onLine={onLine} />
        {children}
      </CaptionsProvider>
    </LiveKitRoom>
  );
}

// LiveKit shares one chat stream per room; this picks out this person's own lines.
function KeepChat({ onLine }: { onLine: (text: string) => void }) {
  const room = useRoomContext();
  const { chatMessages } = useChat();
  const saved = useRef(new Set<string>());
  useEffect(() => {
    for (const m of chatMessages) {
      if (saved.current.has(m.id) || m.from?.identity !== room.localParticipant.identity) continue;
      saved.current.add(m.id);
      onLine(m.message);
    }
  }, [chatMessages, room, onLine]);
  return null;
}
