"use client";

import { useEffect, useRef, useState } from "react";
import { Mail, Phone, Plus, Search, X } from "lucide-react";
import { searchInvitees, type Invitee } from "@/lib/video/invite-actions";
import { phonesIn, prettyPhone } from "@/lib/video/text-invite";
import { cn } from "@/lib/utils";

// Pick who to invite: search contacts, leads, clients and prospects, or type
// (or paste) numbers or email addresses. Picked people show as chips.

export type Picked = { key: string; label: string; contactId: string | null; name: string | null; phone?: string; email?: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ROLE: Record<string, string> = { lead: "Lead", client: "Client", prospect: "Prospect", contact: "Contact" };

function emailsIn(text: string) {
  const parts = text.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  return { ok: parts.filter((p) => EMAIL.test(p)), bad: parts.filter((p) => !EMAIL.test(p)) };
}

export function PeoplePicker({ mode, value, onChange, max = 20, id }: {
  mode: "phone" | "email"; value: Picked[]; onChange: (v: Picked[]) => void; max?: number; id?: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Invitee[]>([]);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  // Search as they type (debounced); the newest answer wins.
  useEffect(() => {
    if (!open) return;
    const n = ++seq.current;
    const t = setTimeout(() => {
      setLoading(true);
      void searchInvitees(q, mode).then((r) => { if (n === seq.current) { setResults(r); setLoading(false); } });
    }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, mode, open]);

  // Close when clicking outside.
  useEffect(() => {
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, []);

  const typed = q.trim() ? (mode === "phone" ? phonesIn(q) : emailsIn(q)) : { ok: [], bad: [] };
  const has = (v: string) => value.some((p) => (mode === "phone" ? p.phone : p.email) === v);

  function add(items: Picked[]) {
    const fresh = items.filter((p) => !has((mode === "phone" ? p.phone : p.email)!));
    const room = Math.max(0, max - value.length);
    if (fresh.length > room) setNote(`Up to ${max} people at a time.`);
    if (fresh.length && room) onChange([...value, ...fresh.slice(0, room)]);
  }

  function addTyped() {
    setNote(typed.bad.length ? `Couldn't read: ${typed.bad.slice(0, 3).join(", ")}${typed.bad.length > 3 ? "…" : ""}` : null);
    add(typed.ok.map((v) => ({ key: v, label: mode === "phone" ? prettyPhone(v) : v, contactId: null, name: null, ...(mode === "phone" ? { phone: v } : { email: v }) })));
    setQ("");
    setOpen(false); // typed entries are done: don't leave the list over the Send button
  }

  function pick(p: Invitee) {
    const v = (mode === "phone" ? p.phone : p.email)!;
    if (has(v)) { onChange(value.filter((x) => (mode === "phone" ? x.phone : x.email) !== v)); return; }
    setNote(null);
    add([{ key: v, label: p.name, contactId: p.id, name: p.name, ...(mode === "phone" ? { phone: v } : { email: v }) }]);
  }

  const Icon = mode === "phone" ? Phone : Mail;
  return (
    <div ref={box} className="relative">
      <div className="flex min-h-10 w-full flex-wrap items-center gap-1 rounded-lg border border-input bg-transparent px-2 py-1 text-sm focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30"
        onClick={() => box.current?.querySelector("input")?.focus()}>
        <Search className="size-4 shrink-0 text-muted-foreground" />
        {value.map((p) => (
          <span key={p.key} className="flex items-center gap-1 rounded-md bg-muted py-0.5 pr-0.5 pl-2 text-xs font-medium" title={mode === "phone" ? prettyPhone(p.phone!) : p.email}>
            {p.label}
            <button type="button" aria-label={`Remove ${p.label}`} className="rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
              onClick={(e) => { e.stopPropagation(); onChange(value.filter((x) => x.key !== p.key)); }}><X className="size-3" /></button>
          </span>
        ))}
        <input id={id} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); if (typed.ok.length) addTyped(); else if (results[0]) pick(results[0]); }
            else if (e.key === "Backspace" && !q && value.length) onChange(value.slice(0, -1));
            else if (e.key === "Escape") setOpen(false);
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (!/[,;\n]/.test(text)) return;
            e.preventDefault(); setQ(text.replace(/\s*\n\s*/g, ", "));
          }}
          placeholder={value.length ? "" : mode === "phone" ? "Search people, or type numbers" : "Search people, or type email addresses"}
          className="h-8 min-w-32 flex-1 bg-transparent px-1 outline-none placeholder:text-muted-foreground" autoComplete="off" />
      </div>
      {note && <p className="mt-1 text-xs text-destructive">{note}</p>}

      {open && (
        <div className="absolute inset-x-0 top-full z-50 mt-1 max-h-72 overflow-y-auto overscroll-contain rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10">
          {typed.ok.length > 0 && (
            <button type="button" onClick={addTyped} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left hover:bg-accent">
              <Plus className="size-4 text-primary" />
              <span className="min-w-0 flex-1 truncate">Add {typed.ok.length === 1 ? (mode === "phone" ? prettyPhone(typed.ok[0]) : typed.ok[0]) : `${typed.ok.length} ${mode === "phone" ? "numbers" : "addresses"}`}</span>
              <kbd className="text-xs text-muted-foreground">Enter</kbd>
            </button>
          )}
          {results.map((p) => {
            const v = (mode === "phone" ? p.phone : p.email)!;
            const on = has(v);
            return (
              <button key={p.id} type="button" onClick={() => pick(p)}
                className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent", on && "bg-accent/60")}>
                <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                  {p.name.split(/\s+/).map((w) => w.match(/\p{L}/u)?.[0] ?? "").join("").slice(0, 2).toUpperCase() || <Icon className="size-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="flex items-center gap-1 truncate text-xs text-muted-foreground"><Icon className="size-3" />{mode === "phone" ? prettyPhone(v) : v}{p.company && p.company !== p.name ? ` · ${p.company}` : ""}</span>
                </span>
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground uppercase">{ROLE[p.role] ?? p.role}</span>
              </button>
            );
          })}
          {!loading && !results.length && !typed.ok.length && (
            <p className="px-2 py-3 text-center text-muted-foreground">{q ? `No one with ${mode === "phone" ? "a number" : "an email"} matches. Type the full ${mode === "phone" ? "number" : "address"} to add it.` : `No contacts with ${mode === "phone" ? "a phone number" : "an email"} yet. Type one to add it.`}</p>
          )}
          {loading && !results.length && <p className="px-2 py-3 text-center text-muted-foreground">Searching…</p>}
        </div>
      )}
    </div>
  );
}

/** Picked people to what the server actions take. */
export const asTexts = (v: Picked[]) => v.filter((p) => p.phone).map((p) => ({ phone: p.phone!, contactId: p.contactId, name: p.name }));
export const asEmails = (v: Picked[]) => v.filter((p) => p.email).map((p) => ({ email: p.email!, contactId: p.contactId, name: p.name }));
