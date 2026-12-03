// Installing Redial as an app (PWA): one shared state for every Install button.
//
// Browsers send "beforeinstallprompt" once, often before React has loaded, so a
// small script in the root layout (INSTALL_SCRIPT) catches it and keeps it on
// window until this store picks it up.

export type InstallPhase = "idle" | "asking" | "installing" | "done" | "cancelled" | "manual";
type InstallEvent = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type InstallWindow = Window & { __redialInstall?: InstallEvent | null };

export const INSTALL_SCRIPT =
  "addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__redialInstall=e;dispatchEvent(new Event('redial-install'))})";

const KEY = "redial.installed";
let phase: InstallPhase = "idle";
const listeners = new Set<() => void>();
const set = (p: InstallPhase) => { phase = p; listeners.forEach((l) => l()); };
const remember = (on: boolean) => { try { if (on) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch {} };

if (typeof window !== "undefined") {
  // The browser offers to install only when Redial isn't installed, so this
  // also clears a "done" left over from before it was removed.
  const offered = () => { remember(false); if (phase === "done" || phase === "manual") set("idle"); };
  window.addEventListener("redial-install", offered);
  window.addEventListener("appinstalled", () => { (window as InstallWindow).__redialInstall = null; remember(true); set("done"); });
  if ((window as InstallWindow).__redialInstall) remember(false);
  else try { if (localStorage.getItem(KEY)) phase = "done"; } catch {}
}

export const subscribeInstall = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const installPhase = () => phase;
export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

// Must run from a tap. Shows the browser's own install box when there is one;
// otherwise the window lists the steps for this browser.
export async function startInstall() {
  if (phase === "done" || phase === "asking" || phase === "installing") return;
  const w = window as InstallWindow;
  const event = w.__redialInstall;
  if (!event) { set("manual"); return; }
  w.__redialInstall = null;
  set("asking");
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    // "appinstalled" may already have arrived and moved us to done.
    if (installPhase() === "asking") set(outcome === "accepted" ? "installing" : "cancelled");
  } catch {
    set("manual");
  }
}

export type Guide = { where: string; steps: string[]; wrongBrowser?: boolean; help?: { q: string; a: string }[] };

// When the menu has no "Add to Home screen" or "Install app".
const ANDROID_HELP = [
  { q: "The menu is short, or says Open in Chrome", a: "You're inside another app. Tap Open in Chrome. If you don't see it, copy the link below, open Chrome from its own icon, and paste it in the address bar." },
  { q: "You see Downloads but not Add to Home screen", a: "Keep scrolling down the menu. It's below Downloads. Web apps don't show in Downloads." },
  { q: "The page is dark and says Incognito", a: "Incognito can't install apps. Open Redial in a normal tab." },
  { q: "It still isn't there", a: "Open the Play Store and update Google Chrome and Google Play services. Restart your phone and try again." },
  { q: "Nothing worked", a: "Your phone's home screen may not allow web apps. Redial still works in Chrome: tap the star in Chrome's menu to save it as a bookmark." },
];

// The steps for the browser this person is using.
export function installGuide(ua: string, touchPoints: number): Guide {
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && touchPoints > 1);
  const inApp = /FBAN|FBAV|Instagram|LinkedInApp|Line\/|Snapchat|TikTok|musical_ly|GSA\/|; wv\)/.test(ua);
  if (inApp) return {
    where: "You're inside another app", wrongBrowser: true,
    steps: ["Tap Copy link below.", ios ? "Open Safari." : "Open Chrome.", "Paste the link and go to it.", "Open the menu and tap Install web app again."],
  };
  if (ios) return {
    where: /CriOS|EdgiOS|FxiOS/.test(ua) ? "On this iPhone or iPad" : "On iPhone or iPad (Safari)",
    steps: ["Tap the Share button (a square with an arrow pointing up). You may need to tap the three dots first.", "Scroll down and tap Add to Home Screen.", "Tap Add in the top corner.", "Go to your Home Screen and tap the Redial icon."],
  };
  if (/SamsungBrowser/.test(ua)) return {
    where: "On Samsung Internet",
    steps: ["Tap the menu (three lines) at the bottom.", "Tap Add page to, or Add to.", "Tap Home screen, then Add.", "Go to your Home screen and tap the Redial icon."],
  };
  if (/Android/.test(ua)) return {
    where: /Firefox/.test(ua) ? "On Firefox for Android" : "On Android (Chrome)",
    steps: ["Tap the three dots in the corner of the browser.", "Tap Add to Home screen or Install app.", "Tap Install. Wait for your phone to finish.", "Go to your Home screen or app list and tap Redial."],
    ...(/Firefox/.test(ua) ? {} : { help: ANDROID_HELP }),
  };
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Edg|Firefox/.test(ua)) return {
    where: "On Mac (Safari)", steps: ["Open the File menu at the top of the screen.", "Click Add to Dock.", "Click Add.", "Click Redial in your Dock."],
  };
  if (/Firefox/.test(ua)) return {
    where: "Firefox on a computer can't install apps", wrongBrowser: true, steps: ["Click Copy link below.", "Open Chrome or Edge.", "Paste the link and go to it.", "Click Install web app again."],
  };
  return {
    where: "On a computer (Chrome or Edge)",
    steps: ["Look for the install icon at the right end of the address bar.", "No icon? Open the browser menu (three dots). In Chrome choose Cast, save, and share. In Edge choose More tools, then Apps.", "Choose Install Redial, then Install.", "Open Redial from your apps or desktop."],
  };
}
