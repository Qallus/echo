"use client";

import { useState } from "react";
import { Loader2, Paintbrush, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TEMPLATES, type Colors, type Layout, type LayoutText } from "@/lib/creative/layout";
import type { BrandKit } from "@/lib/creative/types";
import { cn } from "@/lib/utils";
import { EditorBrand } from "./editor-brand";

export type ChatLine = { who: "you" | "ai"; text: string };

const WORDS: { key: keyof LayoutText; label: string; max: number }[] = [
  { key: "brand", label: "Brand", max: 40 },
  { key: "headline", label: "Headline", max: 48 },
  { key: "subhead", label: "Subhead", max: 90 },
  { key: "cta", label: "Button", max: 24 },
  { key: "footer", label: "Footer (address, website or phone)", max: 60 },
];

const COLORS: { key: keyof Colors; label: string }[] = [
  { key: "accent", label: "Brand color" },
  { key: "accentFg", label: "Button text" },
  { key: "bg", label: "Panel" },
  { key: "fg", label: "Panel text" },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 border-t pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

// The editor's right side: ask for a change, words, size, template, colors,
// logo and the picture. Every change previews right away; Save keeps it.
export function EditorPanel({ layout, setLayout, artPrompt, setArtPrompt, hasLogo, logoOn, setLogoOn, chat, onAsk, asking, onPaint, painting, kits, kitId, onKit }: {
  layout: Layout; setLayout: (f: (l: Layout) => Layout) => void;
  artPrompt: string; setArtPrompt: (s: string) => void;
  hasLogo: boolean; logoOn: boolean; setLogoOn: (on: boolean) => void;
  chat: ChatLine[]; onAsk: (text: string) => void; asking: boolean;
  onPaint: () => void; painting: boolean;
  kits: BrandKit[]; kitId: string | null; onKit: (id: string | null) => void;
}) {
  const [ask, setAsk] = useState("");
  const send = () => { if (ask.trim().length > 1 && !asking) { onAsk(ask.trim()); setAsk(""); } };
  const setText = (k: keyof LayoutText, v: string) => setLayout((l) => ({ ...l, text: { ...l.text, [k]: v } }));
  const setColor = (k: keyof Colors, v: string) => setLayout((l) => ({ ...l, colors: { ...l.colors, [k]: v } }));
  const scale = layout.scale ?? 1;

  return (
    <div className="space-y-4">
      <Section title="Ask for a change">
        {chat.length > 0 && (
          <ul className="max-h-48 space-y-1.5 overflow-y-auto text-sm">
            {chat.map((c, i) => (
              <li key={i} className={cn("rounded-lg px-2.5 py-1.5", c.who === "you" ? "ml-6 bg-muted" : "mr-6 border")}>{c.text}</li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Input value={ask} onChange={(e) => setAsk(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} maxLength={1000}
            placeholder="Make the headline bigger · Spanish version · sunset background" aria-label="Ask for a change" />
          <Button size="icon" onClick={send} disabled={asking || ask.trim().length < 2} aria-label="Send">
            {asking ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </div>
      </Section>

      <Section title="Brand">
        <EditorBrand kits={kits} kitId={kitId} onKit={onKit} layout={layout} setLayout={setLayout} />
      </Section>

      <Section title="Words">
        {WORDS.map((w) => (
          <label key={w.key} className="block space-y-1">
            <span className="text-xs text-muted-foreground">{w.label}</span>
            <Input value={layout.text[w.key]} maxLength={w.max} onChange={(e) => setText(w.key, e.target.value)} />
          </label>
        ))}
        <label className="block space-y-1 pt-1">
          <span className="flex justify-between text-xs text-muted-foreground"><span>Headline size</span><span>{Math.round(scale * 100)}%</span></span>
          <input type="range" min={60} max={150} step={5} value={Math.round(scale * 100)} className="w-full accent-foreground"
            onChange={(e) => setLayout((l) => ({ ...l, scale: Number(e.target.value) / 100 }))} />
        </label>
      </Section>

      <Section title="Template">
        <div className="flex flex-wrap gap-2">
          {TEMPLATES.map((t) => (
            <Button key={t.id} size="sm" variant={layout.template === t.id ? "default" : "outline"} title={t.hint}
              onClick={() => setLayout((l) => ({ ...l, template: t.id }))}>{t.label}</Button>
          ))}
        </div>
      </Section>

      <Section title="Colors">
        <div className="grid grid-cols-2 gap-2">
          {COLORS.map((c) => (
            <label key={c.key} className="flex items-center gap-2 rounded-lg border px-2 py-1.5 text-sm">
              <input type="color" value={layout.colors[c.key]} onChange={(e) => setColor(c.key, e.target.value)} className="size-7 cursor-pointer rounded border-0 bg-transparent p-0" />
              <span className="min-w-0">
                <span className="block truncate">{c.label}</span>
                <span className="block font-mono text-xs text-muted-foreground uppercase">{layout.colors[c.key]}</span>
              </span>
            </label>
          ))}
        </div>
        {hasLogo && (
          <label className="flex items-center gap-2 pt-1 text-sm">
            <input type="checkbox" checked={logoOn} onChange={(e) => setLogoOn(e.target.checked)} className="size-4 accent-foreground" />
            Show the logo (instead of the brand name)
          </label>
        )}
      </Section>

      <Section title="Picture">
        <Textarea rows={4} value={artPrompt} maxLength={900} onChange={(e) => setArtPrompt(e.target.value)} placeholder="Describe the picture: subject, setting, lighting, mood." />
        <Button variant="outline" className="w-full" onClick={onPaint} disabled={painting || artPrompt.trim().length < 5}>
          {painting ? <><Loader2 className="size-4 animate-spin" /> Painting…</> : <><Paintbrush className="size-4" /> Paint a new picture</>}
        </Button>
        <p className="text-xs text-muted-foreground">A new picture is one AI image (about 20–60 seconds). Words, colors and sizes are free to change.</p>
      </Section>
    </div>
  );
}
