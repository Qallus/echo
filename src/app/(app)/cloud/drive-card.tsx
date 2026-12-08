"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Cloud, ExternalLink, TriangleAlert, Unplug } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { disconnectDrive } from "./actions";

export type DriveState =
  | { connected: false }
  | { connected: true; email: string | null; status: "active" | "error"; lastError: string | null };

const START = "/api/integrations/google/start?for=drive";

// Connect, reconnect or disconnect Google Drive.
export function DriveCard({ state, available }: { state: DriveState; available: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, begin] = useTransition();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <Cloud className="size-5" /> Google Drive
          {state.connected && (state.status === "active"
            ? <Badge variant="outline" className="gap-1 text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="size-3" /> Connected</Badge>
            : <Badge variant="outline" className="gap-1 text-amber-700 dark:text-amber-300"><TriangleAlert className="size-3" /> Needs attention</Badge>)}
        </CardTitle>
        <CardDescription>
          See and open your Drive files from Redial, and add new ones. Redial only reaches files you add from Redial or pick from your Drive.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {!available ? (
          <p className="text-muted-foreground">Coming soon.</p>
        ) : !state.connected ? (
          <div className="space-y-2">
            <Button nativeButton={false} render={<a href={START} />}><Cloud /> Connect Google Drive</Button>
            <p className="text-xs text-muted-foreground">Google shows you exactly what Redial can see before you agree. This is separate from calendar sync.</p>
          </div>
        ) : (
          <>
            <p><span className="text-muted-foreground">Account:</span> {state.email ?? "Google account"}</p>
            {state.lastError && <p className="text-destructive">{state.lastError}</p>}
            <div className="flex flex-wrap items-center gap-2">
              {state.status === "error" && <Button nativeButton={false} render={<a href={START} />}>Reconnect Google Drive</Button>}
              <Button variant="outline" nativeButton={false} render={<a href="https://drive.google.com" target="_blank" rel="noreferrer" />}>
                Open Drive <ExternalLink />
              </Button>
              <Button variant="ghost" disabled={pending} onClick={() => confirm("Disconnect Google Drive? Your files stay in Drive; Redial just stops showing them.") && begin(async () => { setMsg(await disconnectDrive()); router.refresh(); })}>
                <Unplug /> Disconnect
              </Button>
            </div>
          </>
        )}
        {(msg.ok || msg.error) && <p className={msg.error ? "text-destructive" : "text-muted-foreground"}>{msg.error ?? msg.ok}</p>}
      </CardContent>
    </Card>
  );
}
