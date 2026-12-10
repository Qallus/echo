"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { sendLead } from "../actions";

export function LeadForm({ slug, cta, variant }: { slug: string; cta: string; variant: "a" | "b" }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const r = await sendLead({
      slug, variant, name: String(f.get("name") ?? ""), email: String(f.get("email") ?? ""), phone: String(f.get("phone") ?? ""),
      message: String(f.get("message") ?? ""), website: String(f.get("website") ?? ""),
    });
    setBusy(false);
    if (r.error) setError(r.error); else setDone(true);
  };

  if (done) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-xl border bg-background p-4 text-sm">
        <CheckCircle2 className="size-5 text-emerald-600" /> Thanks! We&apos;ll be in touch soon.
      </p>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border bg-background p-4 shadow-sm">
      <div className="space-y-1.5"><Label htmlFor="lead-name">Name</Label><Input id="lead-name" name="name" required maxLength={200} autoComplete="name" /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="lead-email">Email</Label><Input id="lead-email" name="email" type="email" maxLength={320} autoComplete="email" /></div>
        <div className="space-y-1.5"><Label htmlFor="lead-phone">Phone</Label><Input id="lead-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" /></div>
      </div>
      <div className="space-y-1.5"><Label htmlFor="lead-message">Message (optional)</Label><Textarea id="lead-message" name="message" rows={3} maxLength={2000} /></div>
      {/* Honeypot: people never see or fill this. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] size-px opacity-0" />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="size-4 animate-spin" />} {cta}</Button>
    </form>
  );
}
