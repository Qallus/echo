"use client";

import { useEffect, useRef, useState } from "react";
import type { Call, Device } from "@twilio/voice-sdk";
import { Phone, PhoneOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { phoneTestCall } from "@/lib/automations/actions";
import { loadFlowRuns } from "@/lib/flows/actions";
import type { FlowRun } from "@/lib/flows/data";

// Call a phone call automation's saved draft from the browser, the same test
// call Call Tree has: hear it, press keys, and see each block it goes through
// (clicking one selects it on the canvas). Connect blocks ring real numbers;
// AI steps talk with the real assistant; nothing is saved or booked.

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

export function PhoneTestCall({ automationId, saved, labels, onClose, onSelect }: {
  automationId: string; saved: boolean; labels: Record<string, string>; onClose: () => void; onSelect: (node: string) => void;
}) {
  const device = useRef<Device | null>(null);
  const [call, setCall] = useState<Call | null>(null);
  const [state, setState] = useState<"idle" | "connecting" | "live" | "ended">("idle");
  const [error, setError] = useState<string | null>(null);
  const [flowId, setFlowId] = useState<string | null>(null);
  const [run, setRun] = useState<FlowRun | null>(null);
  const started = useRef(0);

  useEffect(() => () => { device.current?.destroy(); }, []);

  // While on the call (and just after), follow the newest test run.
  useEffect(() => {
    if (!flowId || state === "idle") return;
    const poll = async () => {
      const runs = await loadFlowRuns(flowId).catch(() => [] as FlowRun[]);
      const r = runs.find((x) => x.from === "Test call" && new Date(x.startedAt).getTime() >= started.current - 5000);
      if (r) setRun(r);
    };
    const t = window.setInterval(poll, 2000);
    if (state === "ended") void poll();
    return () => window.clearInterval(t);
  }, [state, flowId]);

  async function dial() {
    setError(null);
    setRun(null);
    setState("connecting");
    const r = await phoneTestCall(automationId);
    if (!r.token || !r.ticket || !r.flowId) { setError(r.error ?? "Couldn't start the test call."); setState("idle"); return; }
    setFlowId(r.flowId);
    try {
      const { Device: TwilioDevice } = await import("@twilio/voice-sdk");
      device.current?.destroy();
      device.current = new TwilioDevice(r.token, { closeProtection: true });
      started.current = Date.now();
      const c = await device.current.connect({ params: { TreeTest: r.ticket } });
      setCall(c);
      c.on("accept", () => setState("live"));
      const end = () => { setState("ended"); setCall(null); };
      c.on("disconnect", end); c.on("cancel", end); c.on("reject", end);
      c.on("error", (e: Error) => { setError(e.message); end(); });
    } catch (e) {
      setError((e as Error).message);
      setState("idle");
    }
  }

  return (
    <div className="pointer-events-auto w-80 space-y-3 rounded-2xl border bg-background p-4 shadow-lg">
      <div className="flex items-center justify-between">
        <p className="font-semibold">Test call</p>
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => { call?.disconnect(); onClose(); }}><X /></Button>
      </div>
      <p className="text-xs text-muted-foreground">Calls your saved draft from this browser. Connect blocks ring real numbers. AI steps talk with your real assistant, up to 3 minutes each; nothing is saved to your calls or calendar.</p>
      {state === "live" && (
        <div className="grid grid-cols-3 gap-1.5">
          {KEYS.map((k) => <Button key={k} variant="outline" size="sm" onClick={() => call?.sendDigits(k)}>{k}</Button>)}
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      {call ? (
        <Button variant="destructive" className="w-full" onClick={() => call.disconnect()}><PhoneOff /> {state === "connecting" ? "Cancel" : "Hang up"}</Button>
      ) : (
        <Button className="w-full" disabled={!saved || state === "connecting"} onClick={() => void dial()}><Phone /> {!saved ? "Saving…" : state === "connecting" ? "Calling…" : state === "ended" ? "Call again" : "Call"}</Button>
      )}
      {run && run.steps.length > 0 && (
        <ol className="max-h-48 space-y-1 overflow-y-auto border-t pt-2 text-xs">
          {run.steps.map((s) => (
            <li key={s.seq}>
              <button type="button" onClick={() => onSelect(s.node)} className="w-full rounded px-1 py-0.5 text-left hover:bg-muted">
                <span className="font-medium">{labels[s.node] ?? s.node}</span>{s.transition && <span className="text-muted-foreground"> → {s.transition}</span>}
              </button>
            </li>
          ))}
        </ol>
      )}
      <p className="text-[11px] text-muted-foreground">Your browser will ask to use the microphone.</p>
    </div>
  );
}
