import type { MetadataRoute } from "next";

// Lets Redial be installed as an app (Install app / Add to Home Screen).
// It opens on the dashboard; signed-out visitors land on sign-in. The
// shortcuts show on a long-press (Android) or right-click (desktop) of the icon.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Redial",
    short_name: "Redial",
    description: "Your AI phone assistant answers, screens and records your calls. Echo turns every call and meeting into transcripts, summaries and action items.",
    start_url: "/home?source=pwa",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0a0a0a",
    categories: ["business", "productivity", "communication"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      // app-512 is icon-512 with more space around it, so Android's launch screen shows a smaller mark.
      { src: "/icons/app-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Dialpad", short_name: "Dialpad", description: "Call out and see every call", url: "/calls?source=pwa", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Record", short_name: "Record", description: "Record a call or meeting", url: "/studio?source=pwa", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Texts", short_name: "SMS", description: "Read and send texts", url: "/sms?source=pwa", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Ask Echo", short_name: "Ask Echo", description: "Ask about your calls and meetings", url: "/ask?source=pwa", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
