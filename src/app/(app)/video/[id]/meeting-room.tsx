"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarX, Link2, Phone, PhoneOff } from "lucide-react";
import { LocalDate } from "@/components/local-date";
import { Button } from "@/components/ui/button";
import { MirrorButton } from "@/components/video/mirror-panel";
import { RecordButton, SpeakerLog } from "@/components/video/recording";
import { JoinScreen, VideoRoom, type Choices, type Conn } from "@/components/video/room";
import { cancelMeeting, endMeeting, saveChatMessage } from "@/lib/video/actions";
import { WaitingRoom } from "./waiting-room";

// The meeting for workspace members, full screen: a device check first, then
// the room. Whoever runs it (host, owner or admin) also lets guests in from
// the waiting room and can end it for everyone.

export function MeetingRoom({ meetingId, title, name, canEnd, joinCode, scheduledStart, record, dialIn }: { meetingId: string; title: string; name: string; canEnd: boolean; joinCode: string; scheduledStart: string | null; record: "off" | "ask" | "auto"; dialIn: { number: string; pin: string } | null }) {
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
  const keepLine = useCallback((text: string) => { void saveChatMessage(meetingId, text); }, [meetingId]);

  return (
    <div data-lk-theme="default" className="fixed inset-0 z-50 flex flex-col bg-[#111]">
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-2 text-white">
        <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" onClick={() => router.push("/video")}><ArrowLeft /> Meetings</Button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}
          {scheduledStart && !conn && <span className="ml-2 font-normal text-white/60">Starts <LocalDate iso={scheduledStart} short /></span>}
        </h1>
        {canEnd && <WaitingRoom meetingId={meetingId} />}
        <CopyLink code={joinCode} />
        {dialIn && <CopyDialIn {...dialIn} />}
        {canEnd && scheduledStart && !conn && <CancelButton meetingId={meetingId} onDone={() => router.push(`/video/${meetingId}`)} />}
        {canEnd && conn && <EndButton meetingId={meetingId} onEnded={() => router.push(`/video/${meetingId}`)} />}
      </header>

      {!conn
        ? <JoinScreen name={name} onJoin={join} error={error} onDeviceError={() => setError("Your camera or microphone couldn't start. Check your browser's permissions.")} />
        : <VideoRoom conn={conn} choices={choices} onLeave={() => router.push("/video")} onError={() => setError("The connection to the meeting dropped.")} onLine={keepLine}
            tools={canEnd ? <>{record !== "off" && <RecordButton meetingId={meetingId} auto={record === "auto"} />}<MirrorButton meetingId={meetingId} /></> : null}>
            <SpeakerLog meetingId={meetingId} />
          </VideoRoom>}
    </div>
  );
}

function CopyLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white"
      onClick={() => { void navigator.clipboard.writeText(`${location.origin}/m/${code}`); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
      <Link2 /> {copied ? "Link copied" : "Copy guest link"}
    </Button>
  );
}

// Join by phone: the number and this meeting's PIN; clicking copies both.
function CopyDialIn({ number, pin }: { number: string; pin: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" title="Copy the dial-in number and PIN"
      onClick={() => { void navigator.clipboard.writeText(`Join by phone: call ${number} and enter PIN ${pin} then #`); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
      <Phone /> {copied ? "Dial-in copied" : <><span className="tabular-nums max-md:hidden">{number} · PIN {pin}</span><span className="md:hidden">Dial-in</span></>}
    </Button>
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

function CancelButton({ meetingId, onDone }: { meetingId: string; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      {msg && <span className="text-xs text-red-400">{msg}</span>}
      <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" disabled={pending}
        onClick={() => {
          if (!confirm("Cancel this meeting? Invited guests get an email, and it comes off your calendar.")) return;
          start(async () => { const r = await cancelMeeting(meetingId, Intl.DateTimeFormat().resolvedOptions().timeZone); if (r.ok) onDone(); else setMsg(r.error); });
        }}>
        <CalendarX /> Cancel meeting
      </Button>
    </div>
  );
}
