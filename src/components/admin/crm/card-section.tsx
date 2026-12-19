"use client";

import { useEffect, useState } from "react";
import { Crop, Loader2, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cardPhotoLink } from "@/lib/crm/card-photo-actions";
import type { LogoBox } from "@/lib/crm/scan-card";
import { cn } from "@/lib/utils";
import { LogoCropper } from "./card-logo";

// The "Business card" part of the contact form.
//  * New contact from a scan: the card photo, a switch to keep it with the
//    contact or not, and the logo (found on the card automatically, or
//    cropped by hand).
//  * Editing a contact that has a card photo: the photo and a Remove button
//    (removed when the form is saved).

export function ScannedCardSection({ photo, logoFound, logoBox, onLogo }: {
  photo: string; logoFound: boolean; logoBox?: LogoBox | null; onLogo: (logo: string) => void;
}) {
  const [keep, setKeep] = useState(true);
  const [cropping, setCropping] = useState(false);
  const [cropped, setCropped] = useState(false);

  return (
    <div className="space-y-3 rounded-xl border bg-muted/30 p-3 sm:col-span-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">Business card</p>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={keep} onCheckedChange={setKeep} /> Keep card photo
        </label>
      </div>
      {keep && <input type="hidden" name="card_photo" value={photo} />}
      {cropping ? (
        <LogoCropper photo={photo} initial={logoBox} onCancel={() => setCropping(false)}
          onUse={(logo) => { onLogo(logo); setCropping(false); setCropped(true); }} />
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL */}
          <img src={photo} alt="The scanned business card" className={cn("max-h-44 rounded-lg border object-contain transition", !keep && "opacity-40 grayscale")} />
          <p className="text-xs text-muted-foreground">
            {keep ? "The card photo is saved with the contact. You can remove it later by editing the contact." : "The card photo won't be saved. Turn the switch back on to keep it."}
          </p>
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-background p-2 text-sm">
            {logoFound || cropped
              ? <span className="flex min-w-0 flex-1 items-center gap-1.5"><Sparkles className="size-4 shrink-0 text-sky-500" />{cropped ? "Logo cropped from the card." : "Logo found on the card and added below."}</span>
              : <span className="min-w-0 flex-1 text-muted-foreground">No logo was found on the card.</span>}
            <Button type="button" size="sm" variant="outline" onClick={() => setCropping(true)}>
              <Crop /> {logoFound || cropped ? "Adjust logo" : "Crop logo from card"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function SavedCardSection({ contactId }: { contactId: string }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [remove, setRemove] = useState(false);
  useEffect(() => {
    let live = true;
    cardPhotoLink(contactId).then((u) => { if (live) setUrl(u); }, () => { if (live) setUrl(null); });
    return () => { live = false; };
  }, [contactId]);

  return (
    <div className="space-y-2 rounded-xl border bg-muted/30 p-3 sm:col-span-2">
      {remove && <input type="hidden" name="remove_card" value="1" />}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">Business card</p>
        {remove
          ? <Button type="button" size="sm" variant="ghost" onClick={() => setRemove(false)}><RotateCcw /> Undo</Button>
          : <Button type="button" size="sm" variant="outline" className="text-destructive" onClick={() => setRemove(true)}><Trash2 /> Remove</Button>}
      </div>
      {url === undefined ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Loading the card…</p>
        // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
        : url ? <img src={url} alt="The business card" className={cn("max-h-44 rounded-lg border object-contain transition", remove && "opacity-40 grayscale")} />
        : <p className="text-xs text-muted-foreground">The card photo couldn&apos;t be loaded.</p>}
      {remove && <p className="text-xs text-destructive">The card photo will be removed when you save.</p>}
    </div>
  );
}
