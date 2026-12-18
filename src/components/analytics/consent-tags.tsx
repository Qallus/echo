"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { Conversion, TrackingTags } from "@/lib/settings/tracking";

// The cookie banner for the public site, and the analytics and ad tags it
// allows. Nothing loads until the visitor chooses. Analytics covers Google
// Analytics and Tag Manager; Advertising covers Google Ads, Meta, LinkedIn,
// TikTok, X, Pinterest and Microsoft. With Global Privacy Control on,
// Advertising stays off. The choice is kept in this browser (local storage)
// for a year; "Cookie settings" in the footer reopens the banner.
// Conversions come from track() in site-analytics (a "redial:conversion"
// event) and from taps on phone links.

type Choice = { analytics: boolean; ads: boolean };
const KEY = "redial.consent";
const YEAR = 365 * 24 * 60 * 60 * 1000;
export const OPEN_CONSENT = "redial:consent-open";

const gpc = () => (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
function readChoice(): Choice | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as (Choice & { at: number }) | null;
    if (!v || Date.now() - v.at > YEAR) return null;
    return { analytics: !!v.analytics, ads: !!v.ads && !gpc() };
  } catch { return null; }
}
function saveChoice(c: Choice) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...c, at: Date.now() })); } catch { /* private mode */ }
}

type W = Window & Record<string, unknown> & { dataLayer?: unknown[] };
const w = () => window as unknown as W;
const call = (name: string, ...args: unknown[]) => { const f = w()[name]; if (typeof f === "function") (f as (...a: unknown[]) => void)(...args); };

function inline(id: string, code: string) {
  if (document.getElementById(id)) return;
  const s = document.createElement("script");
  s.id = id;
  s.text = code;
  document.head.appendChild(s);
}
function external(id: string, src: string) {
  if (document.getElementById(id)) return;
  const s = document.createElement("script");
  s.id = id; s.async = true; s.src = src;
  document.head.appendChild(s);
}
const q = (s: string) => JSON.stringify(s); // IDs are format-checked; quoted again to be safe

// Loads each allowed tag once. Safe to call again after the choice changes.
function load(t: TrackingTags, c: Choice) {
  const google = (c.analytics && t.ga4) || (c.ads && t.googleAds);
  if (google || (c.analytics && t.gtm)) {
    inline("rd-gtag-init", `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}window.gtag=gtag;`);
    call("gtag", "consent", "update", {
      analytics_storage: c.analytics ? "granted" : "denied",
      ad_storage: c.ads ? "granted" : "denied", ad_user_data: c.ads ? "granted" : "denied", ad_personalization: c.ads ? "granted" : "denied",
    });
  }
  if (google) {
    external("rd-gtag", `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent((c.analytics && t.ga4) || t.googleAds)}`);
    if (!w().__rdGtagJs) { call("gtag", "js", new Date()); w().__rdGtagJs = true; }
    if (c.analytics && t.ga4 && !w().__rdGa4) { call("gtag", "config", t.ga4); w().__rdGa4 = true; }
    if (c.ads && t.googleAds && !w().__rdAds) { call("gtag", "config", t.googleAds); w().__rdAds = true; }
  }
  if (c.analytics && t.gtm && !document.getElementById("rd-gtm")) {
    w().dataLayer!.push({ "gtm.start": Date.now(), event: "gtm.js" });
    external("rd-gtm", `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(t.gtm)}`);
  }
  if (!c.ads) return;
  if (t.metaPixel) inline("rd-meta", `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${q(t.metaPixel)});fbq('track','PageView');`);
  if (t.linkedin) {
    inline("rd-li-init", `window._linkedin_partner_id=${q(t.linkedin)};window._linkedin_data_partner_ids=window._linkedin_data_partner_ids||[];window._linkedin_data_partner_ids.push(window._linkedin_partner_id);`);
    external("rd-li", "https://snap.licdn.com/li.lms-analytics/insight.min.js");
  }
  if (t.tiktok) inline("rd-tt", `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};n=document.createElement("script");n.type="text/javascript",n.async=!0,n.src=r+"?sdkid="+e+"&lib="+t;e=document.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};ttq.load(${q(t.tiktok)});ttq.page()}(window,document,'ttq');`);
  if (t.x) inline("rd-x", `!function(e,t,n,s,u,a){e.twq||(s=e.twq=function(){s.exe?s.exe.apply(s,arguments):s.queue.push(arguments)},s.version='1.1',s.queue=[],u=t.createElement(n),u.async=!0,u.src='https://static.ads-twitter.com/uwt.js',a=t.getElementsByTagName(n)[0],a.parentNode.insertBefore(u,a))}(window,document,'script');twq('config',${q(t.x)});`);
  if (t.pinterest) inline("rd-pin", `!function(e){if(!window.pintrk){window.pintrk=function(){window.pintrk.queue.push(Array.prototype.slice.call(arguments))};var n=window.pintrk;n.queue=[],n.version="3.0";var t=document.createElement("script");t.async=!0,t.src=e;var r=document.getElementsByTagName("script")[0];r.parentNode.insertBefore(t,r)}}("https://s.pinimg.com/ct/core.js");pintrk('load',${q(t.pinterest)});pintrk('page');`);
  if (t.microsoft) inline("rd-uet", `(function(w,d,t,r,u){var f,n,i;w[u]=w[u]||[],f=function(){var o={ti:${q(t.microsoft)},enableAutoSpaTracking:true};o.q=w[u],w[u]=new UET(o),w[u].push("pageLoad")},n=d.createElement(t),n.src=r,n.async=1,n.onload=n.onreadystatechange=function(){var s=this.readyState;s&&s!=="loaded"&&s!=="complete"||(f(),n.onload=n.onreadystatechange=null)},i=d.getElementsByTagName(t)[0],i.parentNode.insertBefore(n,i)})(window,document,"script","https://bat.bing.com/bat.js","uetq");`);
}

// A conversion from track() ("signup", "checkout", "booking", "contact",
// "partners", "waitlist") or a phone tap ("call"), in each network's terms.
const KIND: Record<string, Conversion> = { signup: "signup", checkout: "checkout", booking: "booking", contact: "lead", partners: "lead", waitlist: "lead", call: "call" };
const GA_EVENT: Record<Conversion, string> = { signup: "sign_up", checkout: "begin_checkout", booking: "generate_lead", lead: "generate_lead", call: "click_to_call" };
const META_EVENT: Record<Conversion, string> = { signup: "CompleteRegistration", checkout: "InitiateCheckout", booking: "Schedule", lead: "Lead", call: "Contact" };
const TIKTOK_EVENT: Record<Conversion, string> = { signup: "CompleteRegistration", checkout: "InitiateCheckout", booking: "Contact", lead: "SubmitForm", call: "Contact" };
const PIN_EVENT: Record<Conversion, string> = { signup: "signup", checkout: "checkout", booking: "lead", lead: "lead", call: "lead" };

function convert(t: TrackingTags, c: Choice, name: string) {
  const kind = KIND[name];
  if (!kind) return;
  if (c.analytics && t.ga4) call("gtag", "event", GA_EVENT[kind], { method: name });
  if (!c.ads) return;
  if (t.googleAds && t.adsLabels[kind]) call("gtag", "event", "conversion", { send_to: `${t.googleAds}/${t.adsLabels[kind]}` });
  if (t.metaPixel) call("fbq", "track", META_EVENT[kind]);
  if (t.tiktok) { const ttq = w().ttq as { track?: (e: string) => void } | undefined; ttq?.track?.(TIKTOK_EVENT[kind]); }
  if (t.pinterest) call("pintrk", "track", PIN_EVENT[kind]);
  if (t.microsoft) { const u = w().uetq as unknown[] | { push: (...a: unknown[]) => void } | undefined; u?.push("event", GA_EVENT[kind], {}); }
}

export function ConsentTags({ tags }: { tags: TrackingTags }) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState<Choice>({ analytics: true, ads: true });
  const [noAds, setNoAds] = useState(false);
  const path = usePathname();
  const first = useRef(true);
  const hasAnalytics = Boolean(tags.ga4 || tags.gtm);
  const hasAds = Boolean(tags.googleAds || tags.metaPixel || tags.linkedin || tags.tiktok || tags.x || tags.pinterest || tags.microsoft);

  useEffect(() => {
    const saved = readChoice();
    setNoAds(gpc());
    if (saved) { setChoice(saved); load(tags, saved); } else setOpen(true);
    const reopen = () => { setDraft(readChoice() ?? { analytics: true, ads: !gpc() }); setCustom(true); setOpen(true); };
    window.addEventListener(OPEN_CONSENT, reopen);
    return () => window.removeEventListener(OPEN_CONSENT, reopen);
  }, [tags]);

  // Conversions and phone taps, sent to whatever the visitor allowed.
  useEffect(() => {
    if (!choice) return;
    const onConv = (e: Event) => convert(tags, choice, String((e as CustomEvent).detail ?? ""));
    const onClick = (e: MouseEvent) => { if ((e.target as Element | null)?.closest?.('a[href^="tel:"]')) convert(tags, choice, "call"); };
    window.addEventListener("redial:conversion", onConv);
    document.addEventListener("click", onClick, true);
    return () => { window.removeEventListener("redial:conversion", onConv); document.removeEventListener("click", onClick, true); };
  }, [tags, choice]);

  // This component only sits on the public site, sign-up and sign-in. Leaving
  // them without a full page load (into the dashboard or admin) keeps the
  // loaded scripts running, and Google would log those pages from the
  // browser's history. So Google is switched off while we're away and back on
  // when a public page mounts this again. (Pages first seen on the way back
  // aren't sent; that's mostly staff and customers, who aren't marketing traffic.)
  useEffect(() => {
    if (!choice) return;
    const ids = [choice.analytics && tags.ga4, choice.ads && tags.googleAds].filter(Boolean) as string[];
    for (const id of ids) w()[`ga-disable-${id}`] = false;
    if (w().__rdTagsOff) {
      call("gtag", "consent", "update", {
        analytics_storage: choice.analytics ? "granted" : "denied",
        ad_storage: choice.ads ? "granted" : "denied", ad_user_data: choice.ads ? "granted" : "denied", ad_personalization: choice.ads ? "granted" : "denied",
      });
      w().__rdTagsOff = false;
    }
    return () => {
      for (const id of ids) w()[`ga-disable-${id}`] = true;
      call("gtag", "consent", "update", { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
      w().__rdTagsOff = true;
    };
  }, [choice, tags]);

  // Page views on client-side navigation (Google and Microsoft track these themselves).
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!choice?.ads) return;
    if (tags.metaPixel) call("fbq", "track", "PageView");
    if (tags.tiktok) { const ttq = w().ttq as { page?: () => void } | undefined; ttq?.page?.(); }
    if (tags.pinterest) call("pintrk", "page");
  }, [path, choice, tags]);

  const decide = useCallback((c: Choice) => {
    const final = { analytics: c.analytics && hasAnalytics, ads: c.ads && hasAds && !gpc() };
    const revoked = choice && ((choice.analytics && !final.analytics) || (choice.ads && !final.ads));
    saveChoice(final);
    setChoice(final);
    setOpen(false);
    setCustom(false);
    // Tags can't be unloaded from a running page; reload so a withdrawal takes effect now.
    if (revoked) window.location.reload(); else load(tags, final);
  }, [choice, hasAnalytics, hasAds, tags]);

  if (!open) return null;
  return (
    <div role="dialog" aria-modal="false" aria-labelledby="consent-title"
      className="fixed inset-x-3 bottom-3 z-[60] max-w-md rounded-2xl border bg-background p-4 shadow-xl sm:left-4 sm:right-auto sm:bottom-4">
      <div className="flex items-start gap-3">
        <Cookie className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 space-y-1">
          <h2 id="consent-title" className="text-sm font-semibold">Cookies on redial.si</h2>
          <p className="text-xs text-muted-foreground">
            We&apos;d like to use cookies to measure visits{hasAds ? " and see which ads bring people here" : ""}. Nothing loads unless you allow it.{" "}
            <Link href="/privacy#cookies" className="underline underline-offset-2">Privacy policy</Link>
          </p>
        </div>
      </div>
      {custom && (
        <div className="mt-3 space-y-2 rounded-xl bg-muted/50 p-3 text-sm">
          <Row label="Necessary" detail="Sign-in and security. Always on." checked disabled />
          {hasAnalytics && <Row label="Analytics" detail="Google Analytics: which pages people read." checked={draft.analytics} onChange={(v) => setDraft((d) => ({ ...d, analytics: v }))} />}
          {hasAds && <Row label="Advertising" detail={noAds ? "Off: your browser asks sites not to sell or share data (Global Privacy Control)." : "Ad networks: which ads bring visitors and signups."}
            checked={draft.ads && !noAds} disabled={noAds} onChange={(v) => setDraft((d) => ({ ...d, ads: v }))} />}
        </div>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {custom ? (
          <Button size="sm" onClick={() => decide(draft)}>Save choices</Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => { setDraft({ analytics: true, ads: !noAds }); setCustom(true); }}>Choose</Button>
        )}
        <Button size="sm" variant="outline" onClick={() => decide({ analytics: false, ads: false })}>Reject all</Button>
        {!custom && <Button size="sm" onClick={() => decide({ analytics: true, ads: true })}>Accept all</Button>}
      </div>
    </div>
  );
}

function Row({ label, detail, checked, disabled, onChange }: { label: string; detail: string; checked: boolean; disabled?: boolean; onChange?: (v: boolean) => void }) {
  return (
    <label className="flex items-start justify-between gap-3">
      <span className="min-w-0"><span className="block font-medium">{label}</span><span className="block text-xs text-muted-foreground">{detail}</span></span>
      <Switch className="mt-1" checked={checked} disabled={disabled} onCheckedChange={(v) => onChange?.(v)} aria-label={label} />
    </label>
  );
}

// Footer link that reopens the banner.
export function CookieSettingsLink({ className }: { className?: string }) {
  return <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT))}>Cookie settings</button>;
}
