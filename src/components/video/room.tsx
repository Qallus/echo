"use client";

import "@livekit/components-styles";
import { useEffect, useRef, useState } from "react";
import { preferredCamera, rememberCamera } from "./camera";
import { LiveKitRoom, PreJoin, VideoConference, useChat, useRoomContext } from "@livekit/components-react";
import { CaptionsButton, CaptionsOverlay, CaptionsProvider } from "./captions";
import { RecordingBadge } from "./recording";

// The pieces members and guests share: the device check (camera, mic, name)
// and the room itself (LiveKit's video grid, screen share, chat and devices).

export type Choices = { username: string; videoEnabled: boolean; audioEnabled: boolean; videoDeviceId: string; audioDeviceId: string };
export type Conn = { url: string; token: string };

export function JoinScreen({ name, label = "Join meeting", onJoin, error, onDeviceError, children }: {
  name: string; label?: string; onJoin: (c: Choices) => void; error: string | null; onDeviceError: () => void; children?: React.ReactNode;
}) {
  // Pick a real camera first (camera.ts), then show LiveKit's device check.
  const [camera, setCamera] = useState<string | undefined | null>(null);
  useEffect(() => { void preferredCamera().then(setCamera); }, []);
  return (
    <div className="grid flex-1 place-items-center overflow-auto p-4">
      <div className="w-full max-w-xl">
        {camera === null
          ? <div className="grid aspect-video place-items-center rounded-lg bg-black/40 text-sm text-white/70">Finding your camera…</div>
          : <PreJoin defaults={{ username: name, videoEnabled: true, audioEnabled: true, ...(camera ? { videoDeviceId: camera } : {}) }} joinLabel={label} userLabel="Your name"
              onSubmit={(c) => { void rememberCamera((c as Choices).videoDeviceId); onJoin(c as Choices); }} onError={onDeviceError} />}
        {children}
        {error && <p className="mt-3 text-center text-sm text-red-400">{error}</p>}
      </div>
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
