"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, ListOrdered, Package, Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { PlaybookView } from "@/components/live-agents/playbook-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PLAYBOOK_MAX, STARTER_STEPS, type Playbook, type PlaybookPart } from "@/lib/live-agents/playbook";
import { savePlaybookPart, saveTransferNumber } from "@/lib/live-agents/playbook-actions";

// A business writes its playbook here: call steps, people and products. Each
// row opens in a side panel. The preview shows what its Live Agents see.

type Row = Record<string, string> & { id: string };
type Field = { key: string; label: string; max: number; long?: boolean; required?: boolean; hint?: string; status?: boolean };
const PARTS: Record<PlaybookPart, { title: string; one: string; desc: string; icon: typeof Package; fields: Field[]; sub: (r: Row) => string }> = {
  steps: {
    title: "Call steps", one: "step", desc: "What to do on a call, in order, and what to say.", icon: ListOrdered, sub: (r) => r.say,
    fields: [
      { key: "name", label: "Step name", max: 40, required: true },
      { key: "say", label: "What to say", max: 1000, long: true, required: true, hint: "{business} and {agent} turn into the real names." },
      { key: "tip", label: "Tip for the agent", max: 500, long: true, hint: "Optional. The caller doesn't hear this." },
    ],
  },
  people: {
    title: "People and extensions", one: "person", desc: "Who's on your team. Agents see names and extensions, never phone numbers.", icon: UsersRound,
    sub: (r) => [r.job, r.ext && `ext. ${r.ext}`, r.status === "away" ? "Away" : "Available"].filter(Boolean).join(" · "),
    fields: [
      { key: "name", label: "Name", max: 60, required: true }, { key: "job", label: "Job", max: 60 },
      { key: "ext", label: "Extension", max: 6, hint: "Numbers only, up to 6." }, { key: "phone", label: "Transfer number", max: 24, hint: "Optional. Agents can send calls here but never see the number." }, { key: "status", label: "Available now", max: 10, status: true },
    ],
  },
  products: {
    title: "Products and services", one: "product", desc: "What you sell, so agents never guess a price.", icon: Package, sub: (r) => [r.price, r.note].filter(Boolean).join(" · "),
    fields: [{ key: "name", label: "Name", max: 80, required: true }, { key: "price", label: "Price", max: 40, hint: "For example: $89 or From $49 a month." }, { key: "note", label: "Note", max: 300, long: true }],
  },
};
const ORDER: PlaybookPart[] = ["steps", "people", "products"];

export function PlaybookEditor({ workspaces, playbooks, numbers }: { workspaces: { id: string; name: string }[]; playbooks: Record<string, Playbook>; numbers: Record<string, Record<string, string>> }) {
  const [ws, setWs] = useState(workspaces[0].id);
  const [books, setBooks] = useState(playbooks);
  const [phones, setPhones] = useState(numbers);
  const [edit, setEdit] = useState<{ part: PlaybookPart; row: Row; isNew: boolean } | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const book = books[ws];
  const business = workspaces.find((w) => w.id === ws)!.name;
  const rowsOf = (part: PlaybookPart) => book[part] as unknown as Row[];

  // `person`: also save (or, with "", remove) that person's transfer number.
  const save = (part: PlaybookPart, rows: Row[], person?: { id: string; phone: string }) => start(async () => {
    setError(undefined);
    if (person && person.phone.trim() !== (phones[ws]?.[person.id] ?? "")) {
      const n = await saveTransferNumber(ws, person.id, person.phone);
      if (n.error) { setError(n.error); return; }
      setPhones((x) => ({ ...x, [ws]: { ...x[ws], [person.id]: n.number ?? "" } }));
    }
    const r = await savePlaybookPart(ws, part, rows as never);
    if (r.error) { setError(r.error); return; }
    setBooks((b) => ({ ...b, [ws]: { ...b[ws], [part]: rows } }));
    setEdit(null);
  });
  const open = (part: PlaybookPart, r: Row) => setEdit({ part, row: part === "people" ? { ...r, phone: phones[ws]?.[r.id] ?? "" } : { ...r }, isNew: false });
  const add = (part: PlaybookPart) => setEdit({ part, isNew: true, row: { id: crypto.randomUUID(), ...(part === "people" ? { status: "available" } : {}) } });
  const move = (part: PlaybookPart, i: number, by: number) => {
    const rows = [...rowsOf(part)];
    [rows[i], rows[i + by]] = [rows[i + by], rows[i]];
    save(part, rows);
  };
  const saveEdit = () => {
    if (!edit) return;
    const missing = PARTS[edit.part].fields.find((f) => f.required && !edit.row[f.key]?.trim());
    if (missing) { setError(`Add: ${missing.label.toLowerCase()}.`); return; }
    const rows = rowsOf(edit.part);
    const { phone = "", ...row } = edit.row;
    save(edit.part, edit.isNew ? [...rows, row as Row] : rows.map((r) => (r.id === row.id ? (row as Row) : r)), edit.part === "people" ? { id: row.id, phone } : undefined);
  };
  const close = () => { setEdit(null); setError(undefined); };

  return (
    <div className="space-y-6">
      {workspaces.length > 1 && <Pick label="Business" className="w-full sm:w-72" value={ws} onChange={(v) => { if (v) { setWs(v); close(); } }} options={workspaces.map((w) => ({ value: w.id, label: w.name }))} />}
      {error && !edit && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {ORDER.map((part) => {
          const { title, one, desc, icon: Icon, sub } = PARTS[part];
          const rows = rowsOf(part);
          return (
            <section key={part} className="min-w-0 rounded-2xl border p-5">
              <div className="flex items-start justify-between gap-3">
                <div><h2 className="flex items-center gap-2 font-semibold"><Icon className="size-4" /> {title}</h2><p className="mt-1 text-sm text-muted-foreground">{desc}</p></div>
                <Button size="sm" variant="outline" disabled={pending || rows.length >= PLAYBOOK_MAX[part]} onClick={() => add(part)} aria-label={`Add a ${one}`}><Plus /> Add</Button>
              </div>
              {rows.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                  Nothing here yet.
                  {part === "steps" && <Button size="sm" className="mt-3 flex" disabled={pending} onClick={() => save("steps", STARTER_STEPS.map((s) => ({ id: crypto.randomUUID(), ...s })))}>Start with 5 common steps</Button>}
                </div>
              ) : (
                <ol className="mt-4 divide-y rounded-xl border">
                  {rows.map((r, i) => (
                    <li key={r.id} className="flex items-center gap-1 p-2">
                      <button type="button" onClick={() => open(part, r)} className="min-w-0 flex-1 rounded-lg px-2 py-1 text-left hover:bg-muted">
                        <span className="block truncate text-sm font-medium">{part === "steps" ? `${i + 1}. ` : ""}{r.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{sub(r)}</span>
                      </button>
                      {part === "people" && <Switch size="sm" checked={r.status !== "away"} disabled={pending} aria-label={`${r.name} is available`} onCheckedChange={(on) => save(part, rows.map((x) => (x.id === r.id ? { ...x, status: on ? "available" : "away" } : x)))} />}
                      {part === "steps" && <>
                        <Button size="icon-sm" variant="ghost" disabled={pending || i === 0} aria-label={`Move ${r.name} up`} onClick={() => move(part, i, -1)}><ArrowUp /></Button>
                        <Button size="icon-sm" variant="ghost" disabled={pending || i === rows.length - 1} aria-label={`Move ${r.name} down`} onClick={() => move(part, i, 1)}><ArrowDown /></Button>
                      </>}
                      <Button size="icon-sm" variant="ghost" disabled={pending} aria-label={`Edit ${r.name}`} onClick={() => open(part, r)}><Pencil /></Button>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          );
        })}
      </div>

      <section>
        <h2 className="font-semibold">What your Live Agents see</h2>
        <p className="mt-1 mb-3 text-sm text-muted-foreground">Only agents you&apos;ve booked can open it. It shows on their screen when your call rings.</p>
        <PlaybookView key={ws} playbook={book} business={business} agent="Jamie" />
      </section>

      <ResponsivePanel open={Boolean(edit)} onOpenChange={(o) => !o && close()} id="playbook" defaultWidth={480}
        title={edit ? `${edit.isNew ? "Add" : "Edit"} ${PARTS[edit.part].one}` : ""}
        footer={edit && (
          <div className="flex items-center gap-2">
            <Button disabled={pending} onClick={saveEdit}>{pending ? "Saving…" : "Save"}</Button>
            <Button variant="outline" onClick={close}>Cancel</Button>
            {!edit.isNew && <Button variant="ghost" className="ml-auto text-destructive" disabled={pending} onClick={() => save(edit.part, rowsOf(edit.part).filter((r) => r.id !== edit.row.id), edit.part === "people" ? { id: edit.row.id, phone: "" } : undefined)}><Trash2 /> Remove</Button>}
          </div>
        )}>
        {edit && (
          <div className="space-y-4">
            {PARTS[edit.part].fields.map((f) => {
              const id = `pb-${f.key}`;
              const set = (v: string) => setEdit({ ...edit, row: { ...edit.row, [f.key]: v } });
              return (
                <div key={f.key} className="space-y-1.5">
                  <Label htmlFor={id}>{f.label}</Label>
                  {f.status ? <Switch id={id} className="block" checked={edit.row.status !== "away"} onCheckedChange={(on) => set(on ? "available" : "away")} />
                    : f.long ? <Textarea id={id} rows={4} maxLength={f.max} value={edit.row[f.key] ?? ""} onChange={(e) => set(e.target.value)} />
                      : <Input id={id} maxLength={f.max} inputMode={f.key === "ext" ? "numeric" : f.key === "phone" ? "tel" : undefined} value={edit.row[f.key] ?? ""} onChange={(e) => set(f.key === "ext" ? e.target.value.replace(/\D/g, "") : e.target.value)} />}
                  {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
                </div>
              );
            })}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
        )}
      </ResponsivePanel>
    </div>
  );
}
