"use client";

import { Plus, Trash2 } from "lucide-react";
import { useChoices } from "@/components/automations/choices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pick } from "@/components/ui/pick";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { MERGE_FIELDS, lowerLabel, type Field } from "@/lib/automations/blocks";
import { RULE_FIELDS, RULE_OPS, type Branch, type Intent, type Rule } from "@/lib/automations/schema";

// One settings field of a block, drawn from its description in the catalog
// (text, number, choice, switch, picker, tags, or a list of paths).

const SOURCE_HINT: Record<string, string> = {
  line: "No Redial lines yet. Set one up first.", emailTemplate: "No email templates yet. Make one on the Emails page, or write it here.",
  agent: "No AI Voice Agents yet. Make one on the AI Voice Agents page.", callTree: "No call trees yet.", member: "", automation: "No other automations yet.",
  stage: "", plan: "No active Plans yet.",
};

export function FieldInput({ field, value, onChange }: { field: Field; value: unknown; onChange: (v: unknown) => void }) {
  const choices = useChoices();
  const label = <span className="text-sm font-medium">{field.label}</span>;
  const help = field.help ? <span className="block text-xs text-muted-foreground">{field.help}</span> : null;
  switch (field.kind) {
    case "text": {
      const v = String(value ?? "");
      return (
        <label className="block space-y-1.5">{label}
          {field.rows ? <Textarea rows={field.rows} maxLength={field.max} value={v} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
            : <Input value={v} maxLength={field.max} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />}
          {field.merge && (
            <span className="flex flex-wrap gap-1">
              {MERGE_FIELDS.slice(0, 6).map((m) => (
                <button key={m} type="button" onClick={(e) => { e.preventDefault(); onChange(`${v}${v && !v.endsWith(" ") ? " " : ""}${m}`); }}
                  className="rounded border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground">{m}</button>
              ))}
            </span>
          )}
          {field.key === "body" && field.max === 1600 && <span className="block text-xs text-muted-foreground">{v.length} characters · about {Math.max(1, Math.ceil(v.length / 153))} text segment{v.length > 160 ? "s" : ""}</span>}
          {help}
        </label>
      );
    }
    case "number":
      return (
        <label className="block space-y-1.5">{label}
          <Input type="number" min={field.min} max={field.max} value={Number(value ?? field.default)} onChange={(e) => onChange(e.target.value === "" ? field.min : Number(e.target.value))} />
          {help}
        </label>
      );
    case "select":
      return <div className="space-y-1.5">{label}<Pick label={field.label} value={String(value ?? field.default)} onChange={onChange} options={field.options.map(([v, l]) => ({ value: v, label: l }))} />{help}</div>;
    case "toggle":
      return <label className="flex items-center justify-between gap-3">{label}<Switch checked={Boolean(value)} onCheckedChange={(c) => onChange(c)} /></label>;
    case "pick": {
      const opts = choices[field.source];
      const v = String(value ?? "");
      const missing = v && !opts.some((o) => o.value === v);
      return (
        <div className="space-y-1.5">{label}
          <Pick label={field.label} value={v} onChange={onChange} options={[
            { value: "", label: field.none ?? `Choose ${lowerLabel(field.label)}…` },
            ...(missing ? [{ value: v, label: "(no longer available)" }] : []),
            ...opts,
          ]} />
          {!opts.length && SOURCE_HINT[field.source] && <span className="block text-xs text-muted-foreground">{SOURCE_HINT[field.source]}</span>}
          {help}
        </div>
      );
    }
    case "tags": {
      const tags = (value as string[] | undefined) ?? [];
      return (
        <label className="block space-y-1.5">{label}
          <Input value={tags.join(", ")} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value.split(",").map((t) => t.trim().slice(0, 40)).filter(Boolean).slice(0, field.max ?? 20))} />
          <span className="block text-xs text-muted-foreground">Separate tags with commas.</span>
        </label>
      );
    }
    case "list":
      return <ListEditor field={field} value={(value as unknown[]) ?? []} onChange={onChange} />;
  }
}

// Output ids are made from the row's name, kept unique.
function outFor(label: string, taken: string[], fallback: string) {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "p_$1").slice(0, 30) || fallback;
  let id = /^[a-z]/.test(base) ? base : `p_${base}`;
  for (let i = 2; taken.includes(id); i++) id = `${base}_${i}`;
  return id;
}

function ListEditor({ field, value, onChange }: { field: Extract<Field, { kind: "list" }>; value: unknown[]; onChange: (v: unknown) => void }) {
  const rows = value as (Rule | Branch | Intent)[];
  const set = (i: number, patch: Record<string, unknown>) => onChange(rows.map((r, k) => {
    if (k !== i) return r;
    const next = { ...r, ...patch } as Rule | Branch | Intent;
    if ("label" in patch) next.out = outFor(String(patch.label), rows.filter((_, j) => j !== i).map((x) => x.out), next.out);
    return next;
  }));
  const add = () => {
    const taken = rows.map((r) => r.out);
    const n = rows.length + 1;
    const row = field.item === "rule" ? { out: outFor(`rule ${n}`, taken, "rule"), label: "", field: "contact.tags", name: "", op: "contains", value: "" }
      : field.item === "branch" ? { out: outFor(String.fromCharCode(96 + n), taken, "branch"), label: String.fromCharCode(64 + n), percent: 0 }
      : { out: outFor(`path ${n}`, taken, "path"), label: `Path ${n}`, hint: "" };
    onChange([...rows, row]);
  };
  return (
    <div className="space-y-2">
      <span className="text-sm font-medium">{field.label}</span>
      {rows.map((r, i) => (
        <div key={i} className="space-y-2 rounded-lg border bg-muted/30 p-2.5">
          <div className="flex items-center gap-2">
            <Input value={r.label} maxLength={60} placeholder={field.item === "rule" ? `Path name (e.g. VIP)` : "Name"} onChange={(e) => set(i, { label: e.target.value })} className="h-8" aria-label="Path name" />
            {field.item === "branch" && <Input type="number" min={1} max={100} value={(r as Branch).percent} onChange={(e) => set(i, { percent: Number(e.target.value) })} className="h-8 w-20" aria-label="Percent" />}
            <Button size="icon-sm" variant="ghost" disabled={rows.length <= field.min} onClick={() => onChange(rows.filter((_, k) => k !== i))} aria-label="Remove"><Trash2 /></Button>
          </div>
          {field.item === "rule" && (
            <div className="grid grid-cols-2 gap-2">
              <Pick size="sm" label="Field" value={(r as Rule).field} onChange={(v) => set(i, { field: v })} options={RULE_FIELDS.map(([v, l]) => ({ value: v, label: l }))} />
              <Pick size="sm" label="Check" value={(r as Rule).op} onChange={(v) => set(i, { op: v })} options={RULE_OPS.map(([v, l]) => ({ value: v, label: l }))} />
              {(r as Rule).field === "var" && <Input value={(r as Rule).name} placeholder="Saved value name" onChange={(e) => set(i, { name: e.target.value.slice(0, 40) })} className="col-span-2 h-8" />}
              {!["is_set", "is_empty"].includes((r as Rule).op) && <Input value={(r as Rule).value} maxLength={200} placeholder="Value" onChange={(e) => set(i, { value: e.target.value })} className="col-span-2 h-8" aria-label="Value" />}
            </div>
          )}
          {field.item === "intent" && <Input value={(r as Intent).hint} maxLength={300} placeholder="What this reply looks like (helps the AI)" onChange={(e) => set(i, { hint: e.target.value })} className="h-8" />}
        </div>
      ))}
      {rows.length < field.max && <Button size="sm" variant="outline" onClick={add}><Plus /> Add</Button>}
      {field.item === "branch" && <p className="text-xs text-muted-foreground">Total {(rows as Branch[]).reduce((s, b) => s + (b.percent || 0), 0)}% (must be 100%).</p>}
    </div>
  );
}
