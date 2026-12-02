"use client";

import { useEffect } from "react";

// Registers /sw.js on every page so Redial can be installed and shows the
// offline page when the connection drops. The same worker handles push, so
// turning on notifications (Settings → Notifications) reuses it. Skipped in
// development, where build files change on every save.
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
