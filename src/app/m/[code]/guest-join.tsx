"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Hourglass, VideoOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { JoinScreen, VideoRoom, type Choices, type Conn } from "@/components/video/room";

// Guest flow: device check with name (and optional email), then the waiting
// room until the host lets them in, then the meeting. Their place in line is
// kept for this browser tab, so a refresh doesn't send them to the back.

type Pass = { participantId: string; key: string };
type Stage = "setup" | "waiting" | "in" | "denied" | "ended" | "left";

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/video/guest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: res.ok, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

export function GuestJoin({ code, title, host, ended, record, invite }: { code: string; title: string; host: string; ended: boolean; record: "off" | "ask" | "auto"; invite: Pass | null }) {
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

  return (
    <div data-lk-theme="default" className="fixed inset-0 flex flex-col bg-[#111] text-white">
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold">{title}</h1>
          <p className="truncate text-xs text-white/60">Hosted by {host} on Redial</p>
        </div>
      </header>

      {stage === "setup" && (
        <JoinScreen name="" label={invite ? "Join meeting" : "Ask to join"} onJoin={join} error={error} onDeviceError={() => setError("Your camera or microphone couldn't start. Check your browser's permissions.")}>
          <div className="mx-auto mt-3 max-w-[28rem] space-y-2">
            {!invite && (
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email (optional)" autoComplete="email"
                className="border-white/15 bg-white/5 text-white placeholder:text-white/40" />
            )}
            {record !== "off" && (
              <p className="text-center text-xs text-white/60">
                {record === "auto" ? "This meeting is recorded." : "The host may record this meeting."}
              </p>
            )}
          </div>
        </JoinScreen>
      )}

      {stage === "waiting" && (
        <Notice icon={<Hourglass className="size-10 animate-pulse text-white/70" />} title="Waiting for the host to let you in"
          text={`${host} knows you're here. Keep this page open.`} error={error} />
      )}

      {stage === "in" && conn && (
        <VideoRoom conn={conn} choices={choices} onLeave={() => setStage("left")} onError={() => setError("The connection to the meeting dropped.")} onLine={keepLine} />
      )}

      {stage === "denied" && <Notice icon={<VideoOff className="size-10 text-white/70" />} title="The host didn't let you in" text="If you think this is a mistake, ask them for a new link." />}
      {stage === "ended" && <Notice icon={<VideoOff className="size-10 text-white/70" />} title="This meeting has ended" text="You can close this page." />}
      {stage === "left" && (
        <Notice icon={<VideoOff className="size-10 text-white/70" />} title="You left the meeting" text="You can close this page, or rejoin.">
          <button className="mt-4 rounded-md bg-white/10 px-4 py-2 text-sm hover:bg-white/20" onClick={() => { setStage("waiting"); void check(); }}>Rejoin</button>
        </Notice>
      )}
    </div>
  );
}

function Notice({ icon, title, text, error, children }: { icon: React.ReactNode; title: string; text: string; error?: string | null; children?: React.ReactNode }) {
  return (
    <div className="grid flex-1 place-items-center p-6 text-center">
      <div>
        <div className="mx-auto w-fit">{icon}</div>
        <h2 className="mt-4 text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-white/60">{text}</p>
        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        {children}
      </div>
    </div>
  );
}
