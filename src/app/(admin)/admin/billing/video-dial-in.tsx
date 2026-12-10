"use client";

import { useState, useTransition } from "react";
import { Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checkVideoDialIn, connectVideoDialIn } from "@/lib/video/dial-in-actions";

// Admin -> Billing -> Video: phone dial-in. The number and SIP details live
// in Settings -> Integrations -> LiveKit; this connects them on the LiveKit server.
export function VideoDialIn({ number, canManage }: { number: string | null; canManage: boolean }) {
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  return (
    <section className="max-w-xl space-y-3 rounded-xl border p-4">
      <h3 className="flex items-center gap-2 font-medium"><Phone className="size-4 text-muted-foreground" /> Phone dial-in</h3>
      <p className="text-sm text-muted-foreground">
        Guests without a computer call {number ? <span className="font-medium text-foreground tabular-nums">{number}</span> : "the dial-in number"}, enter the meeting&apos;s 8-digit PIN and join by voice.
        Each meeting&apos;s PIN shows on its page and in the invitations.
      </p>
      {!number && <p className="text-sm text-muted-foreground">Set the dial-in number, SIP address and SIP password in Settings → Integrations → LiveKit.</p>}
      {canManage && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={pending} onClick={() => start(async () => setMsg(await connectVideoDialIn()))}>Connect dial-in</Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => setMsg(await checkVideoDialIn()))}>Check</Button>
        </div>
      )}
      {msg.ok && <p className="text-sm text-emerald-600">{msg.ok}</p>}
      {msg.error && <p className="text-sm text-destructive">{msg.error}</p>}
    </section>
  );
}
