"use client";

import { useState, useTransition } from "react";
import { Megaphone, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { deleteBanner, saveBanner, setBannerActive, type BannerInput } from "@/lib/admin/actions/banners";
import { bannerLive, parsePages, type SiteBanner } from "@/lib/banners";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
// <input type="datetime-local"> works in the browser's time zone.
const toLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

function state(b: SiteBanner): { label: string; tone: "live" | "muted" } {
  if (bannerLive(b)) return { label: "Live", tone: "live" };
  if (!b.active) return { label: "Off", tone: "muted" };
  if (b.ends_at && Date.parse(b.ends_at) <= Date.now()) return { label: "Ended", tone: "muted" };
  return { label: `Starts ${when(b.starts_at!)}`, tone: "muted" };
}

// Admin -> Communications -> Notifications: the announcement bar above the
// public site's navigation. The newest live banner for a page is the one shown.
export function BannersPanel({ banners }: { banners: SiteBanner[] }) {
  const [editing, setEditing] = useState<SiteBanner | "new" | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => { const r = await fn(); setError(r.error ?? null); });

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Megaphone className="size-4 text-muted-foreground" /> Site announcement bar</h2>
          <p className="text-sm text-muted-foreground">Shown above the navigation on the public site. When several are live, the newest one for that page shows.</p>
        </div>
        <Button size="sm" onClick={() => setEditing("new")}><Plus /> New banner</Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {banners.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No banners yet.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {banners.map((b) => {
            const s = state(b);
            return (
              <li key={b.id} className="flex flex-wrap items-center gap-3 p-3">
                <div className="min-w-0 flex-1 basis-64">
                  <div className="truncate rounded-md px-3 py-1.5 text-center text-xs" style={{ backgroundColor: b.bg_color, color: b.text_color }}>
                    {b.message}{b.link_text && <span className="ml-2 font-semibold">{b.link_text} →</span>}
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {b.pages.length ? b.pages.join(", ") : "Every public page"}
                    {b.ends_at && ` · ends ${when(b.ends_at)}`}
                    {!b.dismissible && " · can't be closed"}
                  </p>
                </div>
                <Badge variant={s.tone === "live" ? "default" : "outline"}>{s.label}</Badge>
                <Switch checked={b.active} disabled={pending} aria-label={b.active ? "Turn off" : "Turn on"} onCheckedChange={(v) => run(() => setBannerActive(b.id, v))} />
                <Button size="icon-sm" variant="ghost" aria-label="Edit" onClick={() => setEditing(b)}><Pencil /></Button>
                <Button size="icon-sm" variant="ghost" aria-label="Delete" disabled={pending}
                  onClick={() => { if (confirm("Delete this banner? This can't be undone.")) run(() => deleteBanner(b.id)); }}><Trash2 /></Button>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <BannerEditor banner={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

function BannerEditor({ banner, onClose }: { banner: SiteBanner | null; onClose: () => void }) {
  const [f, setF] = useState({
    message: banner?.message ?? "", link_text: banner?.link_text ?? "", link_url: banner?.link_url ?? "",
    bg_color: banner?.bg_color ?? "#18181b", text_color: banner?.text_color ?? "#ffffff",
    pages: banner?.pages.join("\n") ?? "", starts_at: toLocal(banner?.starts_at ?? null), ends_at: toLocal(banner?.ends_at ?? null),
    active: banner?.active ?? false, dismissible: banner?.dismissible ?? true,
  });
  const set = (x: Partial<typeof f>) => setF((p) => ({ ...p, ...x }));
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = () => start(async () => {
    const input: BannerInput = {
      message: f.message, link_text: f.link_text || null, link_url: f.link_url || null, bg_color: f.bg_color, text_color: f.text_color,
      pages: parsePages(f.pages), starts_at: fromLocal(f.starts_at), ends_at: fromLocal(f.ends_at), active: f.active, dismissible: f.dismissible,
    };
    const r = await saveBanner(banner?.id ?? null, input);
    if (r.error) setError(r.error); else onClose();
  });
  const color = (key: "bg_color" | "text_color", label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`bn-${key}`}>{label}</Label>
      <div className="flex gap-2">
        <input type="color" aria-label={`${label} picker`} value={f[key]} onChange={(x) => set({ [key]: x.target.value })} className="h-9 w-11 shrink-0 cursor-pointer rounded-md border bg-transparent p-1" />
        <Input id={`bn-${key}`} value={f[key]} onChange={(x) => set({ [key]: x.target.value })} maxLength={7} />
      </div>
    </div>
  );

  return (
    <ResponsivePanel open onOpenChange={(o) => !o && onClose()} title={banner ? "Edit banner" : "New banner"} id="site-banner" defaultWidth={560}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={pending} onClick={save}>{pending ? "Saving…" : "Save banner"}</Button>
        </div>
      }>
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Preview</p>
          <div className="rounded-md px-4 py-2.5 text-center text-sm" style={{ backgroundColor: f.bg_color, color: f.text_color }}>
            {f.message || "Your message"}{f.link_text && <span className="ml-3 font-semibold">{f.link_text} →</span>}
          </div>
        </div>
        <div className="space-y-1.5"><Label htmlFor="bn-msg">Message</Label><Textarea id="bn-msg" rows={2} maxLength={200} value={f.message} onChange={(x) => set({ message: x.target.value })} placeholder="Redial launches January 1st." /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="bn-lt">Link text</Label><Input id="bn-lt" maxLength={40} value={f.link_text} onChange={(x) => set({ link_text: x.target.value })} placeholder="Sign up today" /></div>
          <div className="space-y-1.5"><Label htmlFor="bn-lu">Link address</Label><Input id="bn-lu" value={f.link_url} onChange={(x) => set({ link_url: x.target.value })} placeholder="/signup or https://…" /></div>
          {color("bg_color", "Background")}
          {color("text_color", "Text")}
          <div className="space-y-1.5"><Label htmlFor="bn-start">Starts (blank = now)</Label><Input id="bn-start" type="datetime-local" value={f.starts_at} onChange={(x) => set({ starts_at: x.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="bn-end">Ends (blank = never)</Label><Input id="bn-end" type="datetime-local" value={f.ends_at} onChange={(x) => set({ ends_at: x.target.value })} /></div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bn-pages">Pages (one per line; blank = every public page)</Label>
          <Textarea id="bn-pages" rows={3} value={f.pages} onChange={(x) => set({ pages: x.target.value })} placeholder={"/\n/pricing\n/for"} />
          <p className="text-xs text-muted-foreground">&quot;/&quot; is the homepage only. Any other page also covers the pages under it (/for covers every industry page).</p>
        </div>
        <div className="flex flex-wrap gap-5">
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.active} onCheckedChange={(v) => set({ active: v })} /> On</label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.dismissible} onCheckedChange={(v) => set({ dismissible: v })} /> Visitors can close it</label>
        </div>
        <p className="text-xs text-muted-foreground">A closed banner stays hidden for that visitor until you edit it. Keep pricing and launch claims to approved wording.</p>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </ResponsivePanel>
  );
}
