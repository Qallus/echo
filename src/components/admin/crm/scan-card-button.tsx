"use client";

import { useRef, useState, useTransition } from "react";
import { Loader2, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { scanBusinessCard } from "@/lib/crm/scan-card";
import type { Contact, StaffOption } from "@/lib/crm/types";
import { ContactDialog } from "./record-dialogs";

// "Scan card": take a photo of a business card (the camera opens on a phone,
// a file picker on a computer); the AI reads it and the New contact form
// opens filled in, to check and save. The photo is kept on the contact.
export function ScanCardButton({ companies, staff }: { companies: { id: string; name: string }[]; staff: StaffOption[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [found, setFound] = useState<{ contact: Partial<Contact>; photo: string } | null>(null);

  const pick = (file: File | undefined) => {
    if (!file) return;
    setError(undefined);
    start(async () => {
      try {
        const photo = await shrink(file);
        const res = await scanBusinessCard(photo);
        if (res.contact) setFound({ contact: res.contact, photo });
        else setError(res.error);
      } catch {
        setError("The card couldn't be read. Try again.");
      }
    });
  };

  return (
    <>
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      <Button variant="outline" disabled={pending} onClick={() => input.current?.click()} title="Photograph a business card to add it as a contact">
        {pending ? <Loader2 className="animate-spin" /> : <ScanLine />} {pending ? "Reading card…" : "Scan card"}
      </Button>
      {error && <span role="alert" className="self-center text-sm text-destructive">{error}</span>}
      {found && <ContactDialog open onOpenChange={(o) => !o && setFound(null)} prefill={found.contact} cardPhoto={found.photo} companies={companies} staff={staff} />}
    </>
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
