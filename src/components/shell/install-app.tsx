"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Check, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// "Install app": installs Redial as an app (PWA) where the browser offers it
// (Chrome, Edge, Android); on Safari, iPhone and iPad it explains Add to Home
// Screen / Add to Dock. Used on the dashboard, in the sidebar, the website
// footer and the app-store window.
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
const isSafari = () => /Safari/.test(navigator.userAgent) && !/Chrome|CriOS|Edg|FxiOS|Firefox/.test(navigator.userAgent);
const noop = () => () => {};

// Chrome fires beforeinstallprompt once, often before this button mounts, so
// keep it at module level for every button on the page.
let saved: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); saved = e as InstallEvent; listeners.forEach((l) => l()); });
  window.addEventListener("appinstalled", () => { saved = null; listeners.forEach((l) => l()); });
}

export function InstallAppButton({ className, label = "Install app", hideWhenInstalled = false, variant = "outline", size = "sm" }: {
  className?: string; label?: string; hideWhenInstalled?: boolean; variant?: "outline" | "default" | "ghost"; size?: "sm" | "default";
}) {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [done, setDone] = useState(false);
  const [help, setHelp] = useState(false);
  const installed = useSyncExternalStore(noop, standalone, () => false);
  const ios = useSyncExternalStore(noop, isIos, () => false);
  const safari = useSyncExternalStore(noop, isSafari, () => false);

  useEffect(() => {
    const sync = () => { setEvent(saved); if (!saved && standalone()) setDone(true); };
    sync();
    listeners.add(sync);
    return () => { listeners.delete(sync); };
  }, []);

  if (installed || done) {
    return hideWhenInstalled ? null : <Button variant={variant} size={size} disabled className={className}><Check /> Installed</Button>;
  }
  const install = async () => {
    if (!event) { setHelp((h) => !h); return; }
    await event.prompt();
    if ((await event.userChoice).outcome === "accepted") setDone(true);
    saved = null;
    setEvent(null);
  };
  return (
    <div className={cn("min-w-0", className)}>
      <Button variant={variant} size={size} className="w-full" onClick={install} aria-expanded={event ? undefined : help}><Download /> {label}</Button>
      {help && (
        <p className="mt-2 text-xs text-muted-foreground">
          {ios
            ? "In Safari, tap Share (the square with an arrow), then Add to Home Screen. Redial opens full screen from your Home Screen."
            : safari
              ? "In Safari, choose File, then Add to Dock."
              : "In Chrome or Edge, open the browser menu and choose Install Redial (or Cast, save and share, then Install page as app). On Android, choose Add to Home screen."}
        </p>
      )}
    </div>
  );
}
