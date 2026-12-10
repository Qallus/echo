"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BookOpenText, Download, FileUp, Globe, Loader2, RotateCcw, Save, Sparkles, Star, Trash2, Type, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  fillKitFromWebsite, kitVersions, readKitGuide, removeKitFont, restoreKitVersion, saveBrandKit, setDefaultKit,
  uploadKitFont, uploadKitLogo, type KitVersionRow,
} from "@/lib/creative/kit-actions";
import { EMPTY_TOKENS, layoutColors, parseTokens, toDtcg, type KitTokens } from "@/lib/creative/tokens";
import type { BrandKit, ButtonShape, KitComponents, KitImagery } from "@/lib/creative/types";
import { createClient } from "@/lib/supabase/client";
import { prepare } from "./inspiration-step";
import { useDesignFolder } from "./scope-context";

const COLOR_FIELDS = [
  { id: "accent", label: "Brand color" }, { id: "accentFg", label: "Text on brand color" },
  { id: "bg", label: "Panel" }, { id: "fg", label: "Text on panel" },
] as const;
const SHAPES: { id: ButtonShape; label: string }[] = [{ id: "pill", label: "Pill" }, { id: "rounded", label: "Rounded" }, { id: "square", label: "Square" }];
const IMAGERY = [
  { value: "", label: "Not set" }, { value: "photo", label: "Photos" },
  { value: "illustration", label: "Illustration" }, { value: "3d", label: "3D renders" },
];
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const words = (s: string) => s.split(",").map((w) => w.trim()).filter(Boolean);
const lines = (s: string) => s.split("\n").map((w) => w.trim()).filter(Boolean);
const full = (t: Partial<KitTokens> | null | undefined): KitTokens => ({ ...EMPTY_TOKENS, ...t, color: t?.color ?? {}, roles: t?.roles ?? {}, font: t?.font ?? {}, radius: t?.radius ?? {} });

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function TokenPreview({ t }: { t: KitTokens }) {
  const named = Object.entries(t.color);
  const roles = Object.entries(t.roles).filter(([, v]) => v);
  if (!named.length && !t.font.heading && !t.font.body && t.radius.button === undefined) return <p className="text-sm text-muted-foreground">No tokens yet.</p>;
  return (
    <div className="space-y-2 text-sm">
      {roles.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {roles.map(([k, v]) => <span key={k} className="flex items-center gap-1.5 rounded-md border px-2 py-1"><span className="size-4 rounded border" style={{ background: v }} />{k}</span>)}
        </div>
      )}
      {named.length > 0 && (
        <div className="flex flex-wrap gap-1" aria-label={`${named.length} colors`}>
          {named.slice(0, 40).map(([k, v]) => <span key={k} title={`${k} ${v}`} className="size-5 rounded border" style={{ background: v }} />)}
          {named.length > 40 && <span className="text-xs text-muted-foreground">+{named.length - 40}</span>}
        </div>
      )}
      <p className="text-muted-foreground">
        {[t.font.heading && `Headings: ${t.font.heading}`, t.font.body && t.font.body !== t.font.heading && `Body: ${t.font.body}`, t.radius.button !== undefined && `Button corners: ${t.radius.button}px`, t.source && `From: ${t.source}`].filter(Boolean).join(" · ")}
      </p>
    </div>
  );
}

// One brand kit: the basics, its design system (tokens, fonts, button style,
// a brand guide the AI reads), imagery and words for the AI, and versions.
export function KitForm({ kit, onSaved }: { kit?: BrandKit; onSaved: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(kit?.name ?? "");
  const [website, setWebsite] = useState(kit?.website ?? "");
  const [colors, setColors] = useState<Record<string, string>>({ ...kit?.colors } as Record<string, string>);
  const [voice, setVoice] = useState(kit?.voice ?? "");
  const [notes, setNotes] = useState(kit?.notes ?? "");
  const [tokens, setTokens] = useState<KitTokens>(() => full(kit?.tokens));
  const [components, setComponents] = useState<KitComponents>(kit?.components ?? {});
  const [imagery, setImagery] = useState<KitImagery>(kit?.imagery ?? {});
  const [useText, setUseText] = useState((kit?.imagery?.use ?? []).join(", "));
  const [avoidText, setAvoidText] = useState((kit?.imagery?.avoid ?? []).join(", "));
  const [taglines, setTaglines] = useState((kit?.copy?.taglines ?? []).join("\n"));
  const [banned, setBanned] = useState((kit?.copy?.avoid ?? []).join(", "));
  const [note, setNote] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const logoFile = useRef<HTMLInputElement>(null);

  const input = () => ({
    id: kit?.id, name, website, colors, voice, notes, note,
    tokens, components,
    imagery: { ...imagery, style: imagery.style ?? "", mood: imagery.mood ?? "", use: words(useText).slice(0, 12), avoid: words(avoidText).slice(0, 12) },
    copy: { taglines: lines(taglines).slice(0, 10), avoid: words(banned).slice(0, 30) },
  });
  const save = () => start(async () => {
    setError(null);
    const r = await saveBrandKit(input());
    if (!r.ok) { setError(r.error); return; }
    setNote(undefined);
    onSaved();
  });
  const read = () => start(async () => {
    if (!kit) return;
    setError(null);
    const saved = await saveBrandKit(input());
    if (!saved.ok) { setError(saved.error); return; }
    const r = await fillKitFromWebsite(kit.id);
    if (!r.ok) setError(r.error);
    router.refresh();
    onSaved();
  });
  const uploadLogo = (f: File) => start(async () => {
    if (!kit) return;
    const form = new FormData();
    form.set("file", f);
    const r = await uploadKitLogo(kit.id, form);
    if (!r.ok) { setError(r.error); return; }
    router.refresh();
  });
  const makeDefault = (on: boolean) => start(async () => {
    if (!kit) return;
    const r = await setDefaultKit(kit.id, on);
    if (!r.ok) setError(r.error);
    router.refresh();
  });
  const exportTokens = () => {
    const json = toDtcg({ name: name || "Brand", tokens, colors, components });
    const url = URL.createObjectURL(new Blob([JSON.stringify(json, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(name || "brand").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.tokens.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {kit && (
        <div className="flex flex-wrap items-center gap-2">
          {kit.is_default
            ? <><Badge>House style</Badge><Button size="sm" variant="ghost" disabled={busy} onClick={() => makeDefault(false)}>Unset</Button></>
            : <Button size="sm" variant="outline" disabled={busy} onClick={() => makeDefault(true)} title="Redial's own designs and pitches use the house style"><Star className="size-4" /> Make house style</Button>}
          <Button size="sm" variant="outline" onClick={exportTokens}><Download className="size-4" /> Export tokens</Button>
          <span className="text-xs text-muted-foreground">Version {kit.version || 1}</span>
        </div>
      )}

      <Tabs defaultValue="basics">
        <TabsList className="w-full">
          <TabsTrigger value="basics">Basics</TabsTrigger>
          <TabsTrigger value="system">Design system</TabsTrigger>
          <TabsTrigger value="words">Imagery & words</TabsTrigger>
          {kit && <TabsTrigger value="versions">Versions</TabsTrigger>}
        </TabsList>

        <TabsContent value="basics" className="space-y-4 pt-3">
          {kit && (
            <div className="flex items-center gap-3">
              {kit.logo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={kit.logo} alt="Logo" className="h-16 w-28 rounded-md border bg-white object-contain p-1" />
                : <span className="grid h-16 w-28 place-items-center rounded-md bg-muted text-xs text-muted-foreground">No logo</span>}
              <input ref={logoFile} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadLogo(f); }} />
              <Button size="sm" variant="outline" disabled={busy} onClick={() => logoFile.current?.click()}><Upload className="size-4" /> Upload logo</Button>
            </div>
          )}
          <Field label="Name" htmlFor="kit-name"><Input id="kit-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Website" htmlFor="kit-site" hint="Reading the website fills in a missing logo, colors and facts (phone, address).">
            <div className="flex gap-2">
              <Input id="kit-site" value={website} placeholder="example.com" onChange={(e) => setWebsite(e.target.value)} />
              {kit && <Button variant="outline" disabled={busy || !website} onClick={read}><Globe className="size-4" /> Read it</Button>}
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            {COLOR_FIELDS.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input type="color" value={colors[c.id] ?? "#888888"} onChange={(e) => setColors((x) => ({ ...x, [c.id]: e.target.value }))} className="size-8 cursor-pointer rounded border bg-transparent" />
                {c.label}
              </label>
            ))}
          </div>
          <Field label="Voice and tone" htmlFor="kit-voice"><Textarea id="kit-voice" rows={2} value={voice} maxLength={4000} placeholder="Friendly, family-run, a little playful." onChange={(e) => setVoice(e.target.value)} /></Field>
          <Field label="Facts and notes" htmlFor="kit-notes"><Textarea id="kit-notes" rows={4} value={notes} maxLength={4000} placeholder="Phone, address, hours, best sellers…" onChange={(e) => setNotes(e.target.value)} /></Field>
        </TabsContent>

        <TabsContent value="system" className="space-y-5 pt-3">
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Tokens</h3>
            <TokenPreview t={tokens} />
            <TokenImport onImport={(t) => {
              setTokens(t);
              const c = layoutColors(t);
              if (c) setColors(c);
              const r = t.radius.button;
              if (r !== undefined && !components.button) setComponents((x) => ({ ...x, button: r >= 20 ? "pill" : r <= 2 ? "square" : "rounded" }));
              setNote(`Imported ${t.source ?? "tokens"}`);
            }} />
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Buttons and headlines</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {SHAPES.map((s) => <Button key={s.id} size="sm" variant={(components.button ?? "pill") === s.id ? "default" : "outline"} onClick={() => setComponents((x) => ({ ...x, button: s.id }))}>{s.label}</Button>)}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!!components.uppercase} onChange={(e) => setComponents((x) => ({ ...x, uppercase: e.target.checked }))} className="size-4 accent-foreground" />
              Headlines in capitals
            </label>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Fonts</h3>
            {kit ? <KitFonts kit={kit} onError={setError} /> : <p className="text-sm text-muted-foreground">Save the kit first, then add its font files.</p>}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Read a brand guide</h3>
            {kit
              ? <GuideReader kitId={kit.id} onError={setError} onUse={(p) => {
                  setTokens(p.tokens);
                  if (p.colors) setColors(p.colors);
                  setComponents((x) => ({ ...x, ...p.components }));
                  setImagery(p.imagery);
                  setUseText((p.imagery.use ?? []).join(", "));
                  setAvoidText((p.imagery.avoid ?? []).join(", "));
                  if (p.copy.taglines?.length) setTaglines(p.copy.taglines.join("\n"));
                  if (p.copy.avoid?.length) setBanned(p.copy.avoid.join(", "));
                  if (p.voice) setVoice(p.voice);
                  setNote("Read from a brand guide");
                }} />
              : <p className="text-sm text-muted-foreground">Save the kit first, then add its brand guide.</p>}
          </section>
        </TabsContent>

        <TabsContent value="words" className="space-y-4 pt-3">
          <p className="text-sm text-muted-foreground">New pictures and copy follow these.</p>
          <Field label="Kind of pictures">
            <Pick label="Kind of pictures" value={imagery.style ?? ""} options={IMAGERY} onChange={(v) => setImagery((x) => ({ ...x, style: v as KitImagery["style"] }))} />
          </Field>
          <Field label="Mood" htmlFor="kit-mood"><Input id="kit-mood" value={imagery.mood ?? ""} maxLength={300} placeholder="Warm morning light, real people, candid" onChange={(e) => setImagery((x) => ({ ...x, mood: e.target.value }))} /></Field>
          <Field label="Show" htmlFor="kit-use" hint="Separate with commas."><Input id="kit-use" value={useText} placeholder="fresh tortillas, the team, our storefront" onChange={(e) => setUseText(e.target.value)} /></Field>
          <Field label="Never show" htmlFor="kit-avoid" hint="Separate with commas."><Input id="kit-avoid" value={avoidText} placeholder="alcohol, stock-photo handshakes" onChange={(e) => setAvoidText(e.target.value)} /></Field>
          <Field label="Taglines" htmlFor="kit-taglines" hint="One per line. Used word for word when they fit."><Textarea id="kit-taglines" rows={3} value={taglines} onChange={(e) => setTaglines(e.target.value)} /></Field>
          <Field label="Words to avoid" htmlFor="kit-banned" hint="Separate with commas."><Input id="kit-banned" value={banned} placeholder="cheap, deal, guarantee" onChange={(e) => setBanned(e.target.value)} /></Field>
        </TabsContent>

        {kit && (
          <TabsContent value="versions" className="pt-3">
            <KitVersions kitId={kit.id} onRestored={() => { router.refresh(); onSaved(); }} onError={setError} />
          </TabsContent>
        )}
      </Tabs>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={busy || !name.trim()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save</Button>
        {note && <span className="text-xs text-muted-foreground">{note}: check it, then Save.</span>}
      </div>
    </div>
  );
}

function TokenImport({ onImport }: { onImport: (t: KitTokens) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const run = (body: string, filename = "") => {
    setError(null);
    try { onImport(parseTokens(body, filename)); setText(""); } catch (e) { setError(e instanceof Error ? e.message : "That couldn't be read."); }
  };
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-xs"
        placeholder={"Paste tokens JSON (DTCG, Style Dictionary, Tokens Studio, Figma variables), CSS variables or a Tailwind config"} aria-label="Tokens to import" />
      <input ref={file} type="file" accept=".json,.css,.js,.ts,.mjs,.cjs,.txt" className="hidden"
        onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (f.size > 1024 * 1024) return setError("Keep token files under 1 MB."); run(await f.text(), f.name); }} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!text.trim()} onClick={() => run(text)}><Sparkles className="size-4" /> Read pasted</Button>
        <Button size="sm" variant="outline" onClick={() => file.current?.click()}><FileUp className="size-4" /> Upload a file</Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

function KitFonts({ kit, onError }: { kit: BrandKit; onError: (e: string | null) => void }) {
  const router = useRouter();
  const [licensed, setLicensed] = useState(false);
  const [busy, start] = useTransition();
  const upload = (role: "heading" | "body", f: File) => start(async () => {
    onError(null);
    const form = new FormData();
    form.set("file", f);
    form.set("licensed", licensed ? "yes" : "no");
    const r = await uploadKitFont(kit.id, role, form);
    if (!r.ok) { onError(r.error); return; }
    router.refresh();
  });
  const remove = (role: "heading" | "body") => start(async () => {
    const r = await removeKitFont(kit.id, role);
    if (!r.ok) onError(r.error);
    router.refresh();
  });
  return (
    <div className="space-y-2">
      {(["heading", "body"] as const).map((role) => {
        const f = kit.fonts?.[role];
        return (
          <div key={role} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
            <Type className="size-4 shrink-0 text-muted-foreground" />
            <span className="w-20 shrink-0 capitalize text-muted-foreground">{role === "heading" ? "Headings" : "Body"}</span>
            <span className="min-w-0 flex-1 truncate">{f?.family ?? "Built-in font"}</span>
            {f
              ? <Button size="icon-sm" variant="ghost" aria-label={`Remove the ${role} font`} disabled={busy} onClick={() => remove(role)}><Trash2 className="size-4" /></Button>
              : (
                <label className={licensed && !busy ? "cursor-pointer" : "pointer-events-none opacity-50"}>
                  <input type="file" accept=".ttf,.otf,.woff" className="hidden" disabled={!licensed || busy} onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) upload(role, x); }} />
                  <span className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs"><Upload className="size-3.5" /> Upload</span>
                </label>
              )}
          </div>
        );
      })}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={licensed} onChange={(e) => setLicensed(e.target.checked)} className="mt-0.5 size-4 accent-foreground" />
        <span>I&apos;m licensed to use these fonts in ads and marketing images.</span>
      </label>
      <p className="text-xs text-muted-foreground">TTF, OTF or WOFF, up to 900 KB each. WOFF2 can&apos;t be drawn into pictures.</p>
    </div>
  );
}

type Proposal = Awaited<ReturnType<typeof readKitGuide>> extends { ok: true; data: infer D } | { ok: false } ? D : never;

function GuideReader({ kitId, onUse, onError }: { kitId: string; onUse: (p: Proposal) => void; onError: (e: string | null) => void }) {
  const folder = useDesignFolder();
  const [files, setFiles] = useState<{ name: string; path: string }[]>([]);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const add = async (list: FileList) => {
    onError(null);
    for (const f of [...list].slice(0, 6 - files.length)) {
      setWorking(`Uploading ${f.name}…`);
      try {
        const { blob, ext, type } = await prepare(f);
        const path = `${folder}/kits/${kitId}/guide-${crypto.randomUUID()}.${ext}`;
        const { error } = await createClient().storage.from("creatives").upload(path, blob, { contentType: type, upsert: false });
        if (error) throw new Error("That file couldn't be uploaded.");
        setFiles((x) => [...x, { name: f.name, path }]);
      } catch (e) {
        onError(e instanceof Error ? e.message : "That file couldn't be added.");
      }
    }
    setWorking(null);
  };
  const read = async () => {
    onError(null);
    setWorking("Reading the guide (about a minute)…");
    const r = await readKitGuide(kitId, files.map((f) => f.path));
    setWorking(null);
    if (!r.ok) { onError(r.error); return; }
    setProposal(r.data);
  };

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="text-sm text-muted-foreground">Add the brand guidelines PDF or screenshots of them. The AI proposes colors, fonts, imagery rules and words; you check them before saving.</p>
      <input ref={input} type="file" multiple accept="application/pdf,image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { if (e.target.files) void add(e.target.files); e.target.value = ""; }} />
      {files.length > 0 && <ul className="space-y-1 text-sm">{files.map((f) => <li key={f.path} className="truncate">{f.name}</li>)}</ul>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!!working || files.length >= 6} onClick={() => input.current?.click()}><FileUp className="size-4" /> Add files</Button>
        <Button size="sm" disabled={!!working || !files.length} onClick={read}><BookOpenText className="size-4" /> Read the guide</Button>
      </div>
      {working && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {working}</p>}
      {proposal && (
        <div className="space-y-2 rounded-md bg-muted/50 p-2.5">
          <TokenPreview t={proposal.tokens} />
          {proposal.voice && <p className="text-sm"><span className="text-muted-foreground">Voice:</span> {proposal.voice}</p>}
          {!!proposal.copy.taglines?.length && <p className="text-sm"><span className="text-muted-foreground">Taglines:</span> {proposal.copy.taglines.join(" · ")}</p>}
          {!!proposal.copy.avoid?.length && <p className="text-sm"><span className="text-muted-foreground">Avoid:</span> {proposal.copy.avoid.join(", ")}</p>}
          {proposal.imagery.mood && <p className="text-sm"><span className="text-muted-foreground">Pictures:</span> {[proposal.imagery.style, proposal.imagery.mood].filter(Boolean).join(", ")}</p>}
          <div className="flex gap-2">
            <Button size="sm" onClick={() => { onUse(proposal); setProposal(null); }}>Use these</Button>
            <Button size="sm" variant="ghost" onClick={() => setProposal(null)}>Discard</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function KitVersions({ kitId, onRestored, onError }: { kitId: string; onRestored: () => void; onError: (e: string | null) => void }) {
  const [rows, setRows] = useState<KitVersionRow[] | null>(null);
  const [busy, start] = useTransition();
  useEffect(() => {
    let live = true;
    void kitVersions(kitId).then((r) => { if (live) setRows(r.ok ? r.data : []); });
    return () => { live = false; };
  }, [kitId]);
  if (!rows) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</p>;
  if (!rows.length) return <p className="text-sm text-muted-foreground">No saved versions yet. Each Save keeps one.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((v, i) => (
        <li key={v.id} className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm">
          <span className="w-10 shrink-0 font-medium">v{v.version}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate">{v.note || "Saved"}</span>
            <span className="block text-xs text-muted-foreground">{when(v.created_at)}</span>
          </span>
          {i === 0
            ? <Badge variant="secondary">Current</Badge>
            : <Button size="sm" variant="outline" disabled={busy} onClick={() => start(async () => {
                onError(null);
                const r = await restoreKitVersion(kitId, v.id);
                if (!r.ok) { onError(r.error); return; }
                onRestored();
              })}><RotateCcw className="size-4" /> Restore</Button>}
        </li>
      ))}
    </ul>
  );
}
