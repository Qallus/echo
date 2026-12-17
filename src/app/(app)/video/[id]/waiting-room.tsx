"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { createClient } from "@/lib/supabase/client";
import { letGuestsIn } from "@/lib/video/actions";
import { cn } from "@/lib/utils";

// Guests who opened the link and are waiting to be let in. Checked every few
// seconds; the first one shows right in the header so the host can't miss them.

type Waiting = { id: string; name: string; email: string | null; created_at: string };

export function WaitingRoom({ meetingId }: { meetingId: string }) {
  const [rows, setRows] = useState<Waiting[]>([]);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const db = createClient();
    let live = true;
    const load = async () => {
      const { data } = await db.from("video_participants").select("id, name, email, created_at")
        .eq("meeting_id", meetingId).eq("role", "guest").eq("admitted", false).is("denied_at", null).order("created_at");
      if (live && data) setRows(data);
    };
    void load();
    const t = setInterval(load, 4000);
    return () => { live = false; clearInterval(t); };
  }, [meetingId]);

  const decide = (ids: string[], admit: boolean) => start(async () => {
    setMsg(null);
    const r = await letGuestsIn(meetingId, ids, admit);
    if (!r.ok) { setMsg(r.error); return; }
    setRows((rs) => rs.filter((x) => !ids.includes(x.id)));
  });

  const first = rows[0];
  return (
    <>
      {first && (
        <div className="flex items-center gap-1.5 rounded-full bg-amber-400/15 py-1 pl-3 pr-1 text-xs text-amber-200">
          <span className="max-w-40 truncate max-sm:max-w-20">{first.name} is waiting</span>
          <Button size="xs" className="h-6 rounded-full" disabled={pending} onClick={() => decide([first.id], true)}>Let in</Button>
        </div>
      )}
      <Button size="sm" variant="ghost" aria-label="Waiting room" className={cn("rounded-full text-white hover:bg-white/10 hover:text-white", rows.length > 0 && "text-amber-200")} onClick={() => setOpen(true)}>
        <Users /> <span className="max-sm:hidden">Waiting</span>{rows.length > 0 ? <span className="tabular-nums"> ({rows.length})</span> : ""}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="p-0">
            <SheetTitle>Waiting room</SheetTitle>
            <SheetDescription>Guests who opened your link wait here until you let them in.</SheetDescription>
          </SheetHeader>
          {rows.length === 0 ? <p className="text-sm text-muted-foreground">No one is waiting.</p> : (
            <div className="space-y-2">
              {rows.length > 1 && <Button size="sm" variant="outline" disabled={pending} onClick={() => decide(rows.map((r) => r.id), true)}><Check /> Let everyone in</Button>}
              <ul className="divide-y rounded-lg border">
                {rows.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{r.name}</p>
                      {r.email && <p className="truncate text-xs text-muted-foreground">{r.email}</p>}
                    </div>
                    <Button size="sm" disabled={pending} onClick={() => decide([r.id], true)}><Check /> Let in</Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Turn away ${r.name}`} disabled={pending} onClick={() => decide([r.id], false)}><X /></Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {msg && <p className="text-xs text-destructive">{msg}</p>}
        </SheetContent>
      </Sheet>
    </>
  );
}
