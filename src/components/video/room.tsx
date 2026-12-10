"use client";

import "@livekit/components-styles";
import { useEffect, useRef } from "react";
import { LiveKitRoom, PreJoin, VideoConference, useChat, useRoomContext } from "@livekit/components-react";

// The pieces members and guests share: the device check (camera, mic, name)
// and the room itself (LiveKit's video grid, screen share, chat and devices).

export type Choices = { username: string; videoEnabled: boolean; audioEnabled: boolean; videoDeviceId: string; audioDeviceId: string };
export type Conn = { url: string; token: string };

export function JoinScreen({ name, label = "Join meeting", onJoin, error, onDeviceError, children }: {
  name: string; label?: string; onJoin: (c: Choices) => void; error: string | null; onDeviceError: () => void; children?: React.ReactNode;
}) {
  return (
    <div className="grid flex-1 place-items-center overflow-auto p-4">
      <div className="w-full max-w-xl">
        <PreJoin defaults={{ username: name, videoEnabled: true, audioEnabled: true }} joinLabel={label} userLabel="Your name"
          onSubmit={(c) => onJoin(c as Choices)} onError={onDeviceError} />
        {children}
        {error && <p className="mt-3 text-center text-sm text-red-400">{error}</p>}
      </div>
    </div>
  );
}

/** The live room. onLine is called once for each chat line this person sends. */
export function VideoRoom({ conn, choices, onLeave, onError, onLine }: {
  conn: Conn; choices: Choices | null; onLeave: () => void; onError: () => void; onLine: (text: string) => void;
}) {
  return (
    <LiveKitRoom
      className="min-h-0 flex-1"
      serverUrl={conn.url} token={conn.token} connect
      audio={choices?.audioEnabled ? { deviceId: choices.audioDeviceId || undefined } : false}
      video={choices?.videoEnabled ? { deviceId: choices.videoDeviceId || undefined } : false}
      onDisconnected={onLeave}
      onError={onError}
    >
      <VideoConference />
      <KeepChat onLine={onLine} />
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
