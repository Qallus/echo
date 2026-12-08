"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { ResizableDialog } from "@/components/ui/resizable-dialog";

// A dashboard page's title, shown in the top bar (left of search, theme and
// notifications) with an info button. The page's intro text lives in the info
// window instead of under the title. Phones have no top bar, so the title
// stays at the top of the page there.
export const PAGE_TITLE_SLOT = "page-title-slot";
const noSubscribe = () => () => {};

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  // The top bar's slot (none while rendering on the server).
  const slot = useSyncExternalStore(noSubscribe, () => document.getElementById(PAGE_TITLE_SLOT), () => null);

  const heading = (
    <div className="flex min-w-0 items-center gap-1">
      <h1 className="truncate text-2xl font-semibold tracking-tight">{title}</h1>
      {children && (
        <button type="button" onClick={() => setOpen(true)} aria-label={`About ${title}`} title={`About ${title}`}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          <Info className="size-[18px]" />
        </button>
      )}
    </div>
  );

  return (
    <>
      {slot && createPortal(heading, slot)}
      <div className="md:hidden">{heading}</div>
      {children && (
        <ResizableDialog open={open} onOpenChange={setOpen} title={title} resizable={false}>
          <div className="space-y-2 text-sm text-muted-foreground">{children}</div>
        </ResizableDialog>
      )}
    </>
  );
}
