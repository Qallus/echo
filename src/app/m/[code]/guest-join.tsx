"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, Check, Circle, ShieldCheck, UserRound, VideoOff } from "lucide-react";
import { LocalDate } from "@/components/local-date";
import { Input } from "@/components/ui/input";
import { JoinScreen, MeetingCard, RedialMark, RoomHeader, RoomShell, VideoRoom, type Choices, type Conn } from "@/components/video/room";

// Guest flow: device check with name (and optional email), then the waiting
// room until the host lets them in, then the meeting. Their place in line is
// kept for this browser tab, so a refresh doesn't send them to the back.

type Pass = { participantId: string; key: string };
type Stage = "setup" | "waiting" | "in" | "denied" | "ended" | "left";

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/video/guest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: res.ok, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

export function GuestJoin({ code, title, host, company, startsAt, ended, record, invite }: { code: string; title: string; host: string; company: string | null; startsAt: string | null; ended: boolean; record: "off" | "ask" | "auto"; invite: Pass | null }) {
  const storeKey = `redial-video-guest:${code}`;
  const [stage, setStage] = useState<Stage>(ended ? "ended" : "setup");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [conn, setConn] = useState<Conn | null>(null);
  const pass = useRef<Pass | null>(invite);

  // One check: in, still waiting, turned away or over.
  const check = useCallback(async () => {
    if (!pass.current) return;
    const { body } = await call({ action: "check", code, ...pass.current });
    const status = body.status as string | undefined;
    if (status === "admitted" && typeof body.url === "string" && typeof body.token === "string") { setConn({ url: body.url, token: body.token }); setStage("in"); }
    else if (status === "admitted") setError((body.error as string) ?? "Couldn't connect.");
    else if (status === "denied") setStage("denied");
    else if (status === "ended") setStage("ended");
    else if (status === "not_found") { sessionStorage.removeItem(storeKey); pass.current = null; setStage("setup"); setError("Please join again."); }
  }, [code, storeKey]);

  useEffect(() => {
    if (stage !== "waiting") return;
    const t = setInterval(check, 3000);
    return () => clearInterval(t);
  }, [stage, check]);

  async function join(c: Choices) {
    setError(null);
    setChoices(c);
    if (!pass.current) {
      const saved = sessionStorage.getItem(storeKey);
      if (saved) pass.current = JSON.parse(saved) as Pass;
    }
    if (!pass.current) {
      const { ok, body } = await call({ action: "join", code, name: c.username, email });
      if (!ok || typeof body.participantId !== "string" || typeof body.key !== "string") { setError((body.error as string) ?? "Couldn't join the meeting."); return; }
      pass.current = { participantId: body.participantId, key: body.key };
      sessionStorage.setItem(storeKey, JSON.stringify(pass.current));
    } else if (invite && c.username.trim()) {
      await call({ action: "name", code, ...pass.current, name: c.username }); // invited: show the name they typed
    }
    setStage("waiting");
    await check();
  }

  const keepLine = useCallback((text: string) => { if (pass.current) void call({ action: "line", code, ...pass.current, body: text }); }, [code]);

  const brand = company || host;
  const initials = brand.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  const badge = <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-sm font-bold text-zinc-950">{initials || "R"}</span>;

  return (
    <RoomShell className="z-0">
      <RoomHeader
        lead={badge}
        title={brand}
        sub={company ? `${title} · with ${host}` : title}
        live={stage === "in"}>
        <span className="flex items-center gap-1.5 text-xs text-white/45 max-sm:hidden">on <RedialMark /></span>
        <span className="sm:hidden text-white/45"><RedialMark compact /></span>
      </RoomHeader>

      {stage === "setup" && (
        <JoinScreen name="" label={invite ? "Join meeting" : "Ask to join"} onJoin={join} error={error} onDeviceError={() => setError("Your camera or microphone couldn't start. Check your browser's permissions.")}
          aside={
            <MeetingCard
              eyebrow={<span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white/70">{invite ? <><Check className="size-3.5" /> You&apos;re invited</> : "Video call"}</span>}
              title={title}
              rows={[
                { icon: UserRound, text: company ? <>Hosted by {host}, {company}</> : <>Hosted by {host}</> },
                { icon: CalendarClock, text: startsAt ? <>Starts <LocalDate iso={startsAt} short /></> : "Happening now" },
                { icon: ShieldCheck, text: invite ? "Your link is just for you: you go straight in." : `${host} lets you in from the waiting room.` },
                ...(record !== "off" ? [{ icon: Circle, text: record === "auto" ? "This meeting is recorded." : "The host may record this meeting." }] : []),
              ]}>
              <p className="mt-5 border-t border-white/[0.08] pt-4 text-xs text-white/50">No app or account needed. Check your camera and mic, type your name, then join.</p>
            </MeetingCard>
          }>
          {!invite && (
            <div className="mt-3">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email (optional)" autoComplete="email" aria-label="Your email (optional)"
                className="h-11 rounded-xl border-white/12 bg-white/[0.04] text-white placeholder:text-white/40" />
            </div>
          )}
        </JoinScreen>
      )}

      {stage === "waiting" && (
        <Notice icon={<Waiting initials={initials} />} title={`Waiting for ${host} to let you in`}
          text="They can see you're here. Keep this page open: you'll join the moment they let you in." error={error}>
          <p className="mt-4 text-xs text-white/40">{title}</p>
        </Notice>
      )}

      {stage === "in" && conn && (
        <VideoRoom conn={conn} choices={choices} onLeave={() => setStage("left")} onError={() => setError("The connection to the meeting dropped.")} onLine={keepLine} />
      )}

      {stage === "denied" && <Notice icon={<Ended />} title="The host didn't let you in" text="If you think this is a mistake, ask them for a new link." />}
      {stage === "ended" && <Notice icon={<Ended />} title="This meeting has ended" text={`Thanks for joining ${brand}. You can close this page.`} />}
      {stage === "left" && (
        <Notice icon={<Ended />} title="You left the meeting" text="You can close this page, or rejoin.">
          <button className="mt-5 rounded-full bg-white px-5 py-2 text-sm font-semibold text-zinc-950 hover:bg-zinc-200" onClick={() => { setStage("waiting"); void check(); }}>Rejoin</button>
        </Notice>
      )}
    </RoomShell>
  );
}

// The waiting state: the host's initials with a slow pulse around them.
function Waiting({ initials }: { initials: string }) {
  return (
    <span className="relative grid size-20 place-items-center">
      <span className="absolute inset-0 animate-ping rounded-full bg-white/10 [animation-duration:2.4s]" />
      <span className="absolute inset-2 rounded-full ring-1 ring-white/15" />
      <span className="relative grid size-14 place-items-center rounded-full bg-white text-lg font-bold text-zinc-950">{initials || "R"}</span>
    </span>
  );
}

const Ended = () => <span className="grid size-16 place-items-center rounded-full bg-white/[0.06]"><VideoOff className="size-7 text-white/70" /></span>;

function Notice({ icon, title, text, error, children }: { icon: React.ReactNode; title: string; text: string; error?: string | null; children?: React.ReactNode }) {
  return (
    <div className="grid flex-1 place-items-center p-6 text-center">
      <div className="max-w-sm">
        <div className="mx-auto w-fit">{icon}</div>
        <h2 className="mt-5 text-xl font-semibold tracking-tight text-balance">{title}</h2>
        <p className="mt-2 text-sm text-white/60 text-pretty">{text}</p>
        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        {children}
      </div>
    </div>
  );
}
