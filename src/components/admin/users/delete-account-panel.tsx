"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { deleteAccount } from "@/lib/admin/actions/users";

export type DeleteTarget = { userId: string; email: string; recordings?: number; workspaces?: number; requested?: boolean };

// Admin -> Users: delete one account for good. Says what goes, and the person's
// email must be typed. Opened from the list, the side panel, the request box
// and the person's page. The server checks everything again.
export function DeleteAccountPanel({ target, onClose, onDone }: { target: DeleteTarget | null; onClose: () => void; onDone: () => void }) {
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const close = () => {
    if (pending) return;
    const done = Boolean(result.ok);
    setTyped(""); setResult({}); onClose();
    if (done) onDone();
  };
  const matches = target !== null && typed.trim().toLowerCase() === target.email.toLowerCase();

  return (
    <ResponsivePanel id="delete-account" open={target !== null} onOpenChange={(o) => !o && close()} defaultWidth={480} title="Delete account" description={target?.email}
      footer={result.ok ? <Button onClick={close}>Done</Button> : (
        <div className="flex gap-2">
          <Button variant="outline" disabled={pending} onClick={close}>Keep account</Button>
          <Button variant="destructive" disabled={pending || !matches} onClick={() => start(async () => { if (target) setResult(await deleteAccount(target.userId, typed)); })}>
            <Trash2 /> {pending ? "Deleting…" : "Delete forever"}
          </Button>
        </div>
      )}>
      {target && (
        <div className="space-y-4 p-4 text-sm">
          {result.ok ? <p role="status">{result.ok}</p> : (
            <>
              <p className={target.requested ? "rounded-lg border p-3" : "rounded-lg border border-amber-500/40 bg-amber-500/10 p-3"}>
                {target.requested ? "This person asked to have their account deleted." : "This person hasn't asked for this. Make sure you have the right account."}
              </p>
              <div>
                <p className="font-medium">This can&apos;t be undone. It deletes:</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                  <li>Their sign-in and profile</li>
                  <li>Their Personal workspace, and any workspace only they use{target.workspaces != null ? ` (they're in ${target.workspaces})` : ""}</li>
                  <li>The recordings in those workspaces{target.recordings != null ? ` (${target.recordings} in total across theirs)` : ""}</li>
                  <li>Their phone lines, calls and voicemail</li>
                </ul>
                <p className="mt-2 text-muted-foreground">Workspaces other people use are kept. It stops if they still pay, or own a workspace others use. We email them when it&apos;s done.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="delete-email">Type <span className="font-semibold">{target.email}</span> to confirm</Label>
                <Input id="delete-email" value={typed} autoComplete="off" spellCheck={false} disabled={pending} onChange={(e) => { setTyped(e.target.value); setResult({}); }} />
              </div>
              {result.error && <p role="alert" className="text-destructive">{result.error}</p>}
            </>
          )}
        </div>
      )}
    </ResponsivePanel>
  );
}
