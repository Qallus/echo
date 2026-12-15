"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Label } from "@/components/ui/label";

// Tags as chips: type one and press Enter, Tab or a comma to add it.
// Pasting "a, b, c" adds all three. Backspace in an empty box removes the
// last one. Sends a comma-separated list in a hidden field named `name`.
export function TagInput({ name, label = "Tags", defaultValue = [] }: { name: string; label?: string; defaultValue?: string[] }) {
  const [tags, setTags] = useState<string[]>(defaultValue);
  const [draft, setDraft] = useState("");
  const id = `f-${name}`;

  const add = (raw: string) => {
    const next = raw.split(",").map((t) => t.trim().slice(0, 40)).filter(Boolean);
    if (!next.length) return;
    setTags((cur) => [...cur, ...next.filter((t) => !cur.some((c) => c.toLowerCase() === t.toLowerCase()))].slice(0, 30));
    setDraft("");
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === "Enter" || e.key === "," || (e.key === "Tab" && draft.trim())) && !e.nativeEvent.isComposing) {
      e.preventDefault(); // Enter would submit the form; Tab with text adds the tag instead of moving on.
      add(draft);
    } else if (e.key === "Backspace" && !draft && tags.length) {
      setTags((cur) => cur.slice(0, -1));
    }
  };

  return (
    <div className="space-y-1.5 sm:col-span-2">
      <Label htmlFor={id}>{label}</Label>
      <input type="hidden" name={name} value={[...tags, draft.trim()].filter(Boolean).join(", ")} />
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border bg-transparent px-2 py-1.5 shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30">
        {tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-md bg-secondary py-0.5 pr-1 pl-2 text-sm text-secondary-foreground">
            {t}
            <button type="button" aria-label={`Remove ${t}`} onClick={() => setTags((cur) => cur.filter((c) => c !== t))}
              className="rounded-sm p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"><X className="size-3" /></button>
          </span>
        ))}
        <input id={id} value={draft} onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={onKeyDown} onBlur={() => add(draft)} placeholder={tags.length ? "Add another" : "e.g. Client"}
          className="min-w-24 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground" />
      </div>
      <p className="text-xs text-muted-foreground">Type a tag, then press <kbd className="rounded border px-1 font-sans">Enter</kbd>, <kbd className="rounded border px-1 font-sans">Tab</kbd> or a comma to add it.</p>
    </div>
  );
}
