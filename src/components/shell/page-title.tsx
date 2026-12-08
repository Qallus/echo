"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { ResizableDialog } from "@/components/ui/resizable-dialog";

// A dashboard page's title, shown in the top bar (left of search, theme and
// notifications) with an info button. The page's intro text lives in the info
// window instead of under the title. Phones have no top bar, so the title
// stays at the top of the page there.
// The top bar's slot registers itself here, so a title always finds the
// slot that's on screen (even after the top bar re-renders).
let slotEl: HTMLElement | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function PageTitleSlot({ className }: { className?: string }) {
  return <div className={className} ref={(el) => { slotEl = el; listeners.forEach((fn) => fn()); }} />;
}

export function PageTitle({ title, icon, children }: { title: string; icon?: ReactNode; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  // The top bar's slot (none while rendering on the server).
  const slot = useSyncExternalStore(subscribe, () => slotEl, () => null);

  const heading = (
    <div className="flex min-w-0 items-center gap-1">
      <h1 className="flex min-w-0 items-center gap-2 text-2xl font-semibold tracking-tight [&>svg]:size-6 [&>svg]:shrink-0">{icon}<span className="truncate">{title}</span></h1>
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
