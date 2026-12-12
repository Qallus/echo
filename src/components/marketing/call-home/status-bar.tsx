"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

// The call's status, pinned under the site header. It reads the act in the
// middle of the screen (its data-call-status) as the visitor scrolls.
const TONE: Record<string, string> = {
  Incoming: "bg-amber-400",
  "Ara answering": "ch-bg-blue",
  "Redial answering": "ch-bg-blue",
  Verifying: "bg-amber-400",
  Blocked: "bg-red-500",
  Quiet: "bg-emerald-400",
};

export function StatusBar() {
  const [status, setStatus] = useState("Incoming");
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const mid = window.innerHeight / 2;
      for (const el of document.querySelectorAll<HTMLElement>("[data-call-status]")) {
        const r = el.getBoundingClientRect();
        if (r.top <= mid && r.bottom >= mid) { setStatus(el.dataset.callStatus ?? "Incoming"); return; }
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(read); };
    read();
    window.addEventListener("scroll", schedule, { passive: true });
    // Act 4 changes its own status while pinned, so watch the attribute too.
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-call-status"] });
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", schedule); mo.disconnect(); };
  }, []);

  return (
    <div className="pointer-events-none sticky top-14 z-40 -mb-11 flex h-11 items-center justify-center">
      <div role="status" aria-live="polite"
        className="flex items-center gap-2 rounded-full border border-white/10 ch-bg-pill px-3.5 py-1.5 text-xs font-medium tracking-wide ch-ink ch-sh backdrop-blur">
        <span className="relative flex size-2">
          {status !== "Quiet" && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60 motion-reduce:hidden", TONE[status])} />}
          <span className={cn("relative size-2 rounded-full", TONE[status])} />
        </span>
        <span className="ch-soft">Call</span>
        <span>{status}</span>
      </div>
    </div>
  );
}
