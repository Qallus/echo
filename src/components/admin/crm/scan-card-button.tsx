"use client";

import { useRef, useState } from "react";
import { Check, CircleAlert, Loader2, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { scanBusinessCard, type LogoBox } from "@/lib/crm/scan-card";
import type { Contact, StaffOption } from "@/lib/crm/types";
import { cn } from "@/lib/utils";
import { cropLogo } from "./card-logo";
import { ContactDialog } from "./record-dialogs";

// "Scan card": take a photo of a business card (the camera opens on a phone,
// a file picker on a computer). A panel shows the card being read, a line
// sweeping over it and each step as it happens; then the New contact form
// opens filled in, to check and save. The photo is kept on the contact.

type Phase = "preparing" | "reading" | "filling" | "error";
const STEPS: { label: string; doing: string; after: Phase[] }[] = [
  { label: "Photo ready", doing: "Getting the photo ready…", after: ["reading", "filling"] },
  { label: "Card read", doing: "Reading the card…", after: ["filling"] },
  { label: "Contact filled in", doing: "Filling in the contact…", after: [] },
];
const ACTIVE: Record<Phase, number> = { preparing: 0, reading: 1, filling: 2, error: -1 };

export function ScanCardButton({ companies, staff }: { companies: { id: string; name: string }[]; staff: StaffOption[] }) {
  const input = useRef<HTMLInputElement>(null);
  const run = useRef(0); // ignores a scan that was cancelled
  const [scan, setScan] = useState<{ phase: Phase; photo: string | null; error?: string; failedAt?: number } | null>(null);
  const [found, setFound] = useState<{ contact: Partial<Contact>; photo: string | null; logoBox?: LogoBox | null } | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const me = ++run.current;
    const live = () => run.current === me;
    const preview = URL.createObjectURL(file);
    setScan({ phase: "preparing", photo: preview });
    let photo: string;
    try {
      photo = await shrink(file);
    } catch {
      URL.revokeObjectURL(preview);
      if (live()) setScan({ phase: "error", photo: null, failedAt: 0, error: "That photo couldn't be opened. Try a JPEG or PNG." });
      return;
    }
    URL.revokeObjectURL(preview);
    if (!live()) return;
    setScan({ phase: "reading", photo });
    const res = await scanBusinessCard(photo).catch(() => ({ contact: undefined, error: "The card couldn't be read. Check your connection and try again." }));
    if (!live()) return;
    if (!res.contact) { setScan({ phase: "error", photo, failedAt: 1, error: res.error }); return; }
    setScan({ phase: "filling", photo });
    // The logo the AI found, cropped out of the card for the Business logo field.
    const [logo] = await Promise.all([
      res.logoBox ? cropLogo(photo, res.logoBox) : Promise.resolve(null),
      new Promise((r) => setTimeout(r, 700)), // let the last tick land before the form opens
    ]);
    if (!live()) return;
    setScan(null);
    setFound({ contact: logo ? { ...res.contact, logo } : res.contact, photo, logoBox: res.logoBox });
  };

  const close = () => { run.current++; setScan(null); };
  const retry = () => { close(); input.current?.click(); };
  const byHand = () => { const photo = scan?.photo ?? null; close(); setFound({ contact: {}, photo: photo?.startsWith("data:") ? photo : null }); };
  const busy = scan && scan.phase !== "error";

  return (
    <>
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      <Button variant="outline" disabled={Boolean(busy)} onClick={() => input.current?.click()} title="Photograph a business card to add it as a contact">
        {busy ? <Loader2 className="animate-spin" /> : <ScanLine />} {busy ? "Scanning…" : "Scan card"}
      </Button>

      <ResponsivePanel id="crm-card-scan" open={Boolean(scan)} onOpenChange={(o) => !o && close()}
        title={scan?.phase === "error" ? "Couldn't read the card" : "Scanning business card"}
        description={scan?.phase === "error" ? undefined : "Hold on a few seconds while we read it."}
        footer={scan?.phase === "error" ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button variant="outline" onClick={byHand}>Add by hand</Button>
            <Button onClick={retry}><ScanLine /> Try another photo</Button>
          </div>
        ) : (
          <div className="flex justify-end"><Button variant="ghost" onClick={close}>Cancel</Button></div>
        )}>
        {scan && <ScanView {...scan} />}
      </ResponsivePanel>

      {found && <ContactDialog open onOpenChange={(o) => !o && setFound(null)} prefill={found.contact} cardPhoto={found.photo ?? undefined} logoBox={found.logoBox} companies={companies} staff={staff} />}
    </>
  );
}

function ScanView({ phase, photo, error, failedAt = -1 }: { phase: Phase; photo: string | null; error?: string; failedAt?: number }) {
  const failed = phase === "error";
  const scanning = phase === "preparing" || phase === "reading";
  return (
    <div className="space-y-5" aria-live="polite">
      <div className={cn("relative mx-auto aspect-[1.75] w-full max-w-md overflow-hidden rounded-xl border bg-muted shadow-sm", failed && "border-destructive/50")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a local photo */}
        {photo && <img src={photo} alt="Your business card" className={cn("size-full object-contain transition", failed && "opacity-50 grayscale", phase === "filling" && "opacity-90")} />}
        {/* Viewfinder corners */}
        {["left-2 top-2 border-l-2 border-t-2 rounded-tl-md", "right-2 top-2 border-r-2 border-t-2 rounded-tr-md", "left-2 bottom-2 border-l-2 border-b-2 rounded-bl-md", "right-2 bottom-2 border-r-2 border-b-2 rounded-br-md"].map((c) => (
          <span key={c} aria-hidden className={cn("absolute size-6", failed ? "border-destructive" : phase === "filling" ? "border-emerald-500" : "border-sky-500", c)} />
        ))}
        {scanning && (
          <span aria-hidden className="card-scan absolute inset-x-0 -translate-y-1/2">
            <span className="block h-10 bg-gradient-to-b from-transparent via-sky-400/25 to-transparent" />
            <span className="absolute inset-x-3 top-1/2 h-0.5 rounded-full bg-sky-500 shadow-[0_0_14px_3px] shadow-sky-400/70" />
          </span>
        )}
        {phase === "filling" && (
          <span className="card-step absolute inset-0 grid place-items-center bg-emerald-500/10">
            <span className="grid size-12 place-items-center rounded-full bg-emerald-500 text-white shadow-lg"><Check className="size-6" /></span>
          </span>
        )}
      </div>

      <ol className="mx-auto max-w-md space-y-2.5">
        {STEPS.map((s, i) => {
          const done = s.after.includes(phase) || (phase === "filling" && i === 2);
          const active = ACTIVE[phase] === i && !done;
          const bad = failed && failedAt === i;
          const waiting = !done && !active && !bad;
          return (
            <li key={s.label} className={cn("card-step flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors",
              active && "border-sky-500/40 bg-sky-500/5", done && "border-emerald-500/30 bg-emerald-500/5", bad && "border-destructive/40 bg-destructive/5", waiting && "text-muted-foreground")}
              style={{ animationDelay: `${i * 80}ms` }}>
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border text-xs font-medium",
                done && "border-emerald-500 bg-emerald-500 text-white", active && "border-sky-500 text-sky-600", bad && "border-destructive bg-destructive text-white")}>
                {done ? <Check className="size-3.5" /> : active ? <Loader2 className="size-3.5 animate-spin" /> : bad ? <CircleAlert className="size-3.5" /> : i + 1}
              </span>
              <span className={cn("font-medium", waiting && "font-normal")}>{active ? s.doing : s.label}</span>
            </li>
          );
        })}
      </ol>

      {failed && error && <p role="alert" className="mx-auto max-w-md rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    </div>
  );
}

// Phone photos are several megabytes: send a JPEG at most 1600px on its
// longest side (plenty to read a card, and within the upload limit).
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}
