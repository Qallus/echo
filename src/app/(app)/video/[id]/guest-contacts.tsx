"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { UserPlus, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveGuestAsContact } from "@/lib/video/actions";

// After a meeting: who was there. Guests not yet in the CRM get "Save as
// contact" (matched by email first, otherwise added as a lead).

type Person = { id: string; name: string; email: string | null; role: string; contactId: string | null };

export function GuestContacts({ meetingId, people }: { meetingId: string; people: Person[] }) {
  const [linked, setLinked] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  if (!people.length) return null;

  const save = (id: string) => {
    setBusy(id); setError(null);
    start(async () => {
      const r = await saveGuestAsContact(meetingId, id);
      if (r.ok) setLinked((l) => ({ ...l, [id]: r.data.contactId })); else setError(r.error);
      setBusy(null);
    });
  };

  return (
    <div className="mt-6 overflow-hidden rounded-2xl border bg-card text-left">
      <div className="border-b px-5 py-3 text-sm font-semibold">Who was there</div>
      <ul className="divide-y">
        {people.map((p) => {
          const contactId = linked[p.id] ?? p.contactId;
          return (
            <li key={p.id} className="flex items-center gap-3 px-5 py-3 text-sm">
              <UserRound className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="truncate">{p.name}{p.role === "guest" && <span className="text-muted-foreground"> · guest</span>}</div>
                {p.email && <div className="truncate text-xs text-muted-foreground">{p.email}</div>}
              </div>
              {contactId
                ? <Button size="sm" variant="ghost" nativeButton={false} render={<Link href={`/admin/contacts/${contactId}`} />}>Contact</Button>
                : p.role === "guest" && <Button size="sm" variant="outline" disabled={busy === p.id} onClick={() => save(p.id)}><UserPlus /> {busy === p.id ? "Saving…" : "Save as contact"}</Button>}
            </li>
          );
        })}
      </ul>
      {error && <p className="px-4 pb-3 text-sm text-destructive">{error}</p>}
    </div>
  );
}
