"use client";

import "@livekit/components-styles";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LiveKitRoom, PreJoin, VideoConference, useChat, useRoomContext } from "@livekit/components-react";
import { ArrowLeft, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { endMeeting, saveChatMessage } from "@/lib/video/actions";

// The meeting, full screen: a device check first (camera, mic, name), then the
// room with LiveKit's ready-made video grid, screen share, chat and device
// settings. Chat lines the person sends are kept with the meeting.

type Choices = { username: string; videoEnabled: boolean; audioEnabled: boolean; videoDeviceId: string; audioDeviceId: string };
type Conn = { url: string; token: string };

export function MeetingRoom({ meetingId, title, name, canEnd }: { meetingId: string; title: string; name: string; canEnd: boolean }) {
  const router = useRouter();
  const [choices, setChoices] = useState<Choices | null>(null);
  const [conn, setConn] = useState<Conn | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function join(c: Choices) {
    setError(null);
    const res = await fetch("/api/video/token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ meetingId, name: c.username }) });
    const body = (await res.json().catch(() => ({}))) as Partial<Conn> & { error?: string };
    if (!res.ok || !body.url || !body.token) { setError(body.error ?? "Couldn't join the meeting."); return; }
    setChoices(c);
    setConn({ url: body.url, token: body.token });
  }

  return (
    <div data-lk-theme="default" className="fixed inset-0 z-50 flex flex-col bg-[#111]">
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-2 text-white">
        <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" onClick={() => router.push("/video")}><ArrowLeft /> Meetings</Button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h1>
        {canEnd && conn && <EndButton meetingId={meetingId} onEnded={() => router.push(`/video/${meetingId}`)} />}
      </header>

      {!conn ? (
        <div className="grid flex-1 place-items-center overflow-auto p-4">
          <div className="w-full max-w-xl">
            <PreJoin defaults={{ username: name, videoEnabled: true, audioEnabled: true }} joinLabel="Join meeting" userLabel="Your name" onSubmit={(c) => join(c as Choices)} onError={() => setError("Your camera or microphone couldn't start. Check your browser's permissions.")} />
            {error && <p className="mt-3 text-center text-sm text-red-400">{error}</p>}
          </div>
        </div>
      ) : (
        <LiveKitRoom
          className="min-h-0 flex-1"
          serverUrl={conn.url} token={conn.token} connect
          audio={choices?.audioEnabled ? { deviceId: choices.audioDeviceId || undefined } : false}
          video={choices?.videoEnabled ? { deviceId: choices.videoDeviceId || undefined } : false}
          onDisconnected={() => router.push("/video")}
          onError={() => setError("The connection to the meeting dropped.")}
        >
          <VideoConference />
          <KeepChat meetingId={meetingId} />
        </LiveKitRoom>
      )}
    </div>
  );
}

function EndButton({ meetingId, onEnded }: { meetingId: string; onEnded: () => void }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      {msg && <span className="text-xs text-red-400">{msg}</span>}
      <Button size="sm" variant="destructive" disabled={pending}
        onClick={() => { if (!confirm("End this meeting for everyone?")) return; start(async () => { const r = await endMeeting(meetingId); if (r.ok) onEnded(); else setMsg(r.error); }); }}>
        <PhoneOff /> End for everyone
      </Button>
    </div>
  );
}

// Saves each chat line this person sends (LiveKit shares one chat stream per room).
function KeepChat({ meetingId }: { meetingId: string }) {
  const room = useRoomContext();
  const { chatMessages } = useChat();
  const saved = useRef(new Set<string>());
  useEffect(() => {
    for (const m of chatMessages) {
      if (saved.current.has(m.id) || m.from?.identity !== room.localParticipant.identity) continue;
      saved.current.add(m.id);
      void saveChatMessage(meetingId, m.message);
    }
  }, [chatMessages, meetingId, room]);
  return null;
}
