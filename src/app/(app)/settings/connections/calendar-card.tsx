"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, CheckCircle2, Eraser, ExternalLink, Eye, RefreshCw, TriangleAlert, Unplug } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import type { SyncResult } from "@/lib/calendar/sync-engine";
import { disconnectCalendar, removeOutlookAdditions, setCalendarWorkspace, syncCalendarNow, type CalendarProvider } from "./actions";

export type CalendarState =
  | { connected: false }
  | { connected: true; email: string | null; workspaceId: string | null; status: "active" | "error"; lastError: string | null; lastSyncedAt: string | null };

// What differs between Google and Outlook.
const PROVIDER = {
  google: {
    title: "Google Calendar", name: "Google", account: "Google account", main: "your main Google Calendar",
    note: "Google shows you exactly what Redial can see before you agree. You can disconnect any time.",
    removeAccess: null,
  },
  microsoft: {
    title: "Outlook Calendar", name: "Outlook", account: "Microsoft account", main: "your main Outlook calendar",
    note: "Works with Outlook.com, Hotmail and work or school Microsoft 365 accounts. Microsoft shows you what Redial can see before you agree.",
    removeAccess: "https://account.live.com/consent/Manage",
  },
} as const;

// A sync result in words.
function said(r: SyncResult, name: string): { ok?: string; error?: string; confirm?: boolean } {
  if (r.dryRun && r.plan) {
    const x = r.plan;
    return { ok: `Preview, nothing changed: ${x.bringIn} would come in, ${x.sendNew} new would go to ${name}, ${x.update} updated, ${x.remove} removed, ${x.relink} re-paired.`, confirm: x.bringIn + x.sendNew > 0 };
  }
  if (r.error) return { error: r.error, confirm: r.needsConfirm };
  return { ok: `Synced: ${r.pushed} sent to ${name}, ${r.pulled} brought in, ${r.removed} removed${r.relinked ? `, ${r.relinked} re-paired` : ""}.` };
}

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString();
};

export function CalendarCard({ provider, state, available, workspaces, otherConnected, linked = 0 }: {
  provider: CalendarProvider; state: CalendarState; available: boolean; workspaces: { value: string; label: string }[]; otherConnected: boolean;
  linked?: number; // events paired with this calendar (Outlook: offered for removal)
}) {
  const p = PROVIDER[provider];
  const start = `/api/integrations/${provider}/start`;
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok?: string; error?: string; confirm?: boolean }>({});
  const [pending, begin] = useTransition();
  const run = (fn: () => Promise<{ ok?: string; error?: string }>) => begin(async () => { setMsg(await fn()); router.refresh(); });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <CalendarDays className="size-5" /> {p.title}
          {state.connected && (state.status === "active"
            ? <Badge variant="outline" className="gap-1 text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="size-3" /> Connected</Badge>
            : <Badge variant="outline" className="gap-1 text-amber-700 dark:text-amber-300"><TriangleAlert className="size-3" /> Needs attention</Badge>)}
        </CardTitle>
        <CardDescription>
          Two-way sync: events you add or change in Redial appear in {p.title}, and changes in {p.title} come back to Redial.
          Redial never sends invitations to the people on an event.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {!available ? (
          <p className="text-muted-foreground">Coming soon.</p>
        ) : !state.connected ? (
          <div className="space-y-2">
            <Button nativeButton={false} render={<a href={start} />}>Connect {p.name}</Button>
            <p className="text-xs text-muted-foreground">{p.note}</p>
          </div>
        ) : (
          <>
            <div className="grid gap-1">
              <p><span className="text-muted-foreground">Account:</span> {state.email ?? p.account}</p>
              <p className="text-muted-foreground">{state.lastSyncedAt ? `Last synced ${ago(state.lastSyncedAt)}` : "Not synced yet"}</p>
              {state.lastError && <p className="text-destructive">{state.lastError}</p>}
            </div>
            <div className="max-w-sm space-y-1.5">
              <Label htmlFor={`${provider}-ws`}>Sync with this Redial calendar</Label>
              <Pick id={`${provider}-ws`} label="Redial calendar" options={workspaces} value={state.workspaceId ?? ""} onChange={(v) => v && run(() => setCalendarWorkspace(provider, v))} disabled={pending} />
              <p className="text-xs text-muted-foreground">Events from 30 days ago to 90 days ahead are synced with {p.main}.</p>
              {otherConnected && (
                <p className="text-xs text-muted-foreground">
                  Both Google and Outlook are connected. If one of them already shows the other&apos;s calendar, events can appear twice there.
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {state.status === "error"
                ? <Button nativeButton={false} render={<a href={start} />}>Reconnect {p.name}</Button>
                : <>
                    <Button variant="outline" disabled={pending} onClick={() => run(async () => said(await syncCalendarNow(provider), p.name))}>
                      <RefreshCw className={pending ? "animate-spin" : undefined} /> Sync now
                    </Button>
                    <Button variant="ghost" disabled={pending} onClick={() => run(async () => said(await syncCalendarNow(provider, "preview"), p.name))}>
                      <Eye /> Preview
                    </Button>
                    {msg.confirm && (
                      <Button disabled={pending} onClick={() => run(async () => said(await syncCalendarNow(provider, "force"), p.name))}>Sync anyway</Button>
                    )}
                  </>}
              {provider === "microsoft" && linked > 0 && (
                <Button variant="ghost" disabled={pending} onClick={() => confirm(`Remove up to ${linked} event${linked === 1 ? "" : "s"} Redial added to Outlook? Only events Redial created there are deleted. Your own Outlook events and your Redial calendar stay as they are.`) && run(removeOutlookAdditions)}>
                  <Eraser /> {pending ? "Removing…" : "Remove events Redial added"}
                </Button>
              )}
              <Button variant="ghost" disabled={pending} onClick={() => confirm(`Disconnect ${p.name}? Events already synced stay in both calendars, but changes stop syncing.`) && run(() => disconnectCalendar(provider))}>
                <Unplug /> Disconnect
              </Button>
            </div>
            {p.removeAccess && (
              <p className="text-xs text-muted-foreground">
                Disconnecting deletes Redial&apos;s access keys. To also remove Redial from your Microsoft account, open{" "}
                <a href={p.removeAccess} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline">apps with access <ExternalLink className="size-3" /></a>{" "}
                (work or school accounts: myapps.microsoft.com).
              </p>
            )}
          </>
        )}
        {(msg.ok || msg.error) && <p className={msg.error ? "text-destructive" : "text-muted-foreground"}>{msg.error ?? msg.ok}</p>}
      </CardContent>
    </Card>
  );
}
