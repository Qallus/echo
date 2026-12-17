"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarClock, CalendarX, Circle, Phone, PhoneOff, ShieldCheck } from "lucide-react";
import { LocalDate } from "@/components/local-date";
import { Button } from "@/components/ui/button";
import { InviteButton, type TextLine } from "@/components/video/invite-sheet";
import { MirrorButton } from "@/components/video/mirror-panel";
import { RecordButton, SpeakerLog } from "@/components/video/recording";
import { JoinScreen, MeetingCard, RedialMark, RoomHeader, RoomShell, VideoRoom, type Choices, type Conn } from "@/components/video/room";
import { cancelMeeting, endMeeting, saveChatMessage } from "@/lib/video/actions";
import { WaitingRoom } from "./waiting-room";

// The meeting for workspace members, full screen: a device check first (the
// camera on the left, the meeting and who to invite on the right), then the
// room. Whoever runs it (host, owner or admin) also invites people, lets
// guests in from the waiting room and can end it for everyone.

const RECORD = { off: "Not recorded", ask: "You can record it from the room", auto: "Recorded automatically" } as const;

export function MeetingRoom({ meetingId, title, name, canEnd, joinCode, scheduledStart, record, dialIn, lines }: {
  meetingId: string; title: string; name: string; canEnd: boolean; joinCode: string; scheduledStart: string | null;
  record: "off" | "ask" | "auto"; dialIn: { number: string; pin: string } | null; lines: TextLine[];
}) {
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
  const invite = <InviteButton meetingId={meetingId} joinCode={joinCode} dialIn={dialIn} lines={lines} canInvite={canEnd} />;

  return (
    <RoomShell>
      <RoomHeader
        lead={<>
          <Button variant="ghost" size="icon-sm" aria-label="Back to meetings" className="rounded-full text-white hover:bg-white/10 hover:text-white" onClick={() => router.push("/video")}><ArrowLeft /></Button>
          <span className="max-sm:hidden"><RedialMark /></span>
        </>}
        title={title}
        live={Boolean(conn)}
        sub={!conn ? (scheduledStart ? <>Starts <LocalDate iso={scheduledStart} short /></> : "Ready when you are") : null}
      >
        {canEnd && <WaitingRoom meetingId={meetingId} />}
        {conn && invite}
        {canEnd && scheduledStart && !conn && <CancelButton meetingId={meetingId} onDone={() => router.push(`/video/${meetingId}`)} />}
        {canEnd && conn && <EndButton meetingId={meetingId} onEnded={() => router.push(`/video/${meetingId}`)} />}
      </RoomHeader>

      {!conn
        ? <JoinScreen name={name} onJoin={join} error={error} onDeviceError={() => setError("Your camera or microphone couldn't start. Check your browser's permissions.")}
            aside={
              <MeetingCard
                eyebrow={<span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white/70">{scheduledStart ? "Scheduled" : "Video call"}</span>}
                title={title}
                rows={[
                  { icon: CalendarClock, text: scheduledStart ? <>Starts <LocalDate iso={scheduledStart} short /></> : "Starts when you join" },
                  { icon: ShieldCheck, text: "People you invite go straight in. Anyone with the shared link waits until you let them in." },
                  ...(dialIn ? [{ icon: Phone, text: <span className="tabular-nums">Join by phone: {dialIn.number} · PIN {dialIn.pin}#</span> }] : []),
                  { icon: Circle, text: RECORD[record] },
                ]}>
                <div className="mt-5 border-t border-white/[0.08] pt-4">
                  <p className="mb-3 text-sm text-white/60">{canEnd ? "Text or email people their own link, or copy the shared link." : "Copy the shared link to bring someone else."}</p>
                  {invite}
                </div>
              </MeetingCard>
            } />
        : <VideoRoom conn={conn} choices={choices} onLeave={() => router.push("/video")} onError={() => setError("The connection to the meeting dropped.")} onLine={keepLine}
            tools={canEnd ? <>{record !== "off" && <RecordButton meetingId={meetingId} auto={record === "auto"} />}<MirrorButton meetingId={meetingId} /></> : null}>
            <SpeakerLog meetingId={meetingId} />
          </VideoRoom>}
    </RoomShell>
  );
}

function EndButton({ meetingId, onEnded }: { meetingId: string; onEnded: () => void }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      {msg && <span className="text-xs text-red-400 max-sm:hidden">{msg}</span>}
      <Button size="sm" variant="destructive" className="rounded-full" disabled={pending} aria-label="End for everyone"
        onClick={() => { if (!confirm("End this meeting for everyone?")) return; start(async () => { const r = await endMeeting(meetingId); if (r.ok) onEnded(); else setMsg(r.error); }); }}>
        <PhoneOff /> <span className="max-sm:hidden">End for everyone</span>
      </Button>
    </div>
  );
}

function CancelButton({ meetingId, onDone }: { meetingId: string; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      {msg && <span className="text-xs text-red-400 max-sm:hidden">{msg}</span>}
      <Button size="sm" variant="ghost" className="rounded-full text-white hover:bg-white/10 hover:text-white" disabled={pending} aria-label="Cancel meeting"
        onClick={() => {
          if (!confirm("Cancel this meeting? Invited guests get an email, and it comes off your calendar.")) return;
          start(async () => { const r = await cancelMeeting(meetingId, Intl.DateTimeFormat().resolvedOptions().timeZone); if (r.ok) onDone(); else setMsg(r.error); });
        }}>
        <CalendarX /> <span className="max-sm:hidden">Cancel meeting</span>
      </Button>
    </div>
  );
}
