"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, Infinity as InfinityIcon, LogOut, RotateCcw, Trash2 } from "lucide-react";
import { DeleteAccountPanel } from "@/components/admin/users/delete-account-panel";
import { Button } from "@/components/ui/button";
import { restoreUser, setUnlimited, signOutUserEverywhere, suspendUser } from "@/lib/admin/actions/users";

// Account actions on the Customer 360 page (support, admins, owners).
export function UserActions({ userId, email, suspended, isStaff, requested = false, unlimited = false }: { userId: string; email: string; suspended: boolean; isStaff: boolean; requested?: boolean; unlimited?: boolean }) {
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok?: string; error?: string }>) => start(async () => setMsg(await fn()));
  const [deleting, setDeleting] = useState(false);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={pending}
          onClick={() => confirm(`Sign ${email} out on every device?`) && run(() => signOutUserEverywhere(userId))}>
          <LogOut /> Sign out everywhere
        </Button>
        <Button size="sm" variant={unlimited ? "secondary" : "outline"} disabled={pending}
          onClick={() => {
            if (unlimited) { if (confirm(`Turn off the unlimited plan for ${email}? Their normal plan limits apply again.`)) run(() => setUnlimited(userId, false)); return; }
            const reason = prompt(`Give ${email} unlimited screening minutes, Echo minutes and texts?\n\nReason (kept in the audit log):`);
            if (reason !== null) run(() => setUnlimited(userId, true, reason));
          }}>
          <InfinityIcon /> {unlimited ? "Unlimited plan: on" : "Make unlimited"}
        </Button>
        {suspended ? (
          <Button size="sm" disabled={pending} onClick={() => run(() => restoreUser(userId))}><RotateCcw /> Restore account</Button>
        ) : (
          <Button size="sm" variant="destructive" disabled={pending || isStaff} title={isStaff ? "Remove them from staff first" : undefined}
            onClick={() => {
              const reason = prompt(`Suspend ${email}? They'll be signed out and blocked from Redial until restored.\n\nReason (kept in the audit log):`);
              if (reason !== null) run(() => suspendUser(userId, reason));
            }}>
            <Ban /> Suspend
          </Button>
        )}
        <Button size="sm" variant="outline" className="text-destructive" disabled={pending || isStaff} title={isStaff ? "Remove them from staff first" : undefined} onClick={() => setDeleting(true)}>
          <Trash2 /> Delete account
        </Button>
      </div>
      <DeleteAccountPanel target={deleting ? { userId, email, requested } : null} onClose={() => setDeleting(false)} onDone={() => router.push("/admin/users")} />
      {msg.error && <p className="text-sm text-destructive">{msg.error}</p>}
      {msg.ok && <p className="text-sm text-muted-foreground">{msg.ok}</p>}
    </div>
  );
}
