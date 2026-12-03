"use client";

import { useState } from "react";
import { Check, PhoneForwarded } from "lucide-react";
import { fillIn, type Playbook } from "@/lib/live-agents/playbook";
import { cn } from "@/lib/utils";

// A business's playbook as a Live Agent reads it: call steps on the left, what
// to say in the middle, people and products on the right. Stacks on phones.

const TABS = ["People", "Products"] as const;

// `transfer` is set during a call: who can take it, and how to send it.
export type DeskTransfer = { people: string[]; send: (personId: string, name: string, note: string) => Promise<string | undefined> };

export function PlaybookView({ playbook, business, agent, transfer }: { playbook: Playbook; business: string; agent: string; transfer?: DeskTransfer }) {
  const [to, setTo] = useState<string>();
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string>();
  const send = async (id: string, name: string) => {
    if (!transfer) return;
    setSending(true); setProblem(undefined);
    setProblem(await transfer.send(id, name, note));
    setSending(false);
  };
  const [step, setStep] = useState(0);
  const [tab, setTab] = useState<(typeof TABS)[number]>("People");
  const [find, setFind] = useState("");
  const { steps, people, products } = playbook;
  const at = Math.min(step, Math.max(steps.length - 1, 0));
  const s = steps[at];
  const match = (...parts: string[]) => parts.join(" ").toLowerCase().includes(find.trim().toLowerCase());
  const shownPeople = people.filter((p) => match(p.name, p.job, p.ext));
  const shownProducts = products.filter((p) => match(p.name, p.price, p.note));
  const none = <li className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">{find ? "Nothing matches." : `${business} hasn't added any yet.`}</li>;

  return (
    <div className="grid grid-cols-1 overflow-hidden rounded-xl border bg-background lg:min-h-96 lg:grid-cols-[12rem_minmax(0,1fr)_18rem]">
      <nav aria-label="Call steps" className="min-w-0 border-b p-3 lg:border-r lg:border-b-0">
        <p className="px-1 text-xs font-medium text-muted-foreground">Call steps</p>
        <ol className="mt-2 flex gap-1 overflow-x-auto lg:block lg:space-y-1">
          {steps.map((x, i) => (
            <li key={x.id} className="shrink-0">
              <button type="button" aria-current={i === at ? "step" : undefined} onClick={() => setStep(i)}
                className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm", i === at ? "bg-foreground font-medium text-background" : "hover:bg-muted")}>
                <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs", i < at ? "bg-emerald-700 text-white" : i === at ? "bg-background text-foreground" : "bg-muted")}>{i < at ? <Check className="size-3.5" /> : i + 1}</span>
                {x.name}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div className="flex min-w-0 flex-col p-5">
        {s ? (
          <>
            <div className="flex flex-1 flex-col justify-center" aria-live="polite">
              <p className="text-xs font-medium text-muted-foreground">Say this</p>
              <p className="mt-2 text-xl leading-snug font-semibold break-words whitespace-pre-wrap sm:text-2xl">{fillIn(s.say, business, agent)}</p>
              {s.tip && <p className="mt-4 rounded-xl border border-dashed p-3 text-sm break-words whitespace-pre-wrap">{fillIn(s.tip, business, agent)}</p>}
            </div>
            <div className="mt-4 flex gap-2">
              <button type="button" disabled={at === 0} onClick={() => setStep(at - 1)} className="rounded-lg border px-4 py-2 text-sm hover:bg-muted disabled:opacity-40">Back</button>
              <button type="button" disabled={at >= steps.length - 1} onClick={() => setStep(at + 1)} className="flex-1 rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-40">{steps[at + 1] ? `Next: ${steps[at + 1].name}` : "Last step"}</button>
            </div>
          </>
        ) : <p className="m-auto text-sm text-muted-foreground">No call steps yet.</p>}
      </div>

      <div className="min-w-0 border-t p-3 lg:border-t-0 lg:border-l">
        <div className="flex gap-1" role="group" aria-label="Look up">
          {TABS.map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)} className={cn("flex-1 rounded-lg px-3 py-1.5 text-sm", t === tab ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50")}>{t}</button>)}
        </div>
        <input aria-label={`Find in ${tab.toLowerCase()}`} value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find" className="mt-2 w-full rounded-lg border bg-transparent px-3 py-1.5 text-base sm:text-sm" />
        <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto">
          {tab === "People" ? (shownPeople.length ? shownPeople.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-muted/50 p-3 text-sm">
              <span aria-hidden className={cn("size-2 shrink-0 rounded-full", p.status === "available" ? "bg-emerald-600" : "bg-zinc-400")} />
              <span className="min-w-0 flex-1 leading-tight"><span className="block font-medium break-words">{p.name}</span><span className="text-xs text-muted-foreground">{[p.job, p.status === "available" ? "Available" : "Away"].filter(Boolean).join(" · ")}</span></span>
              {p.ext && <span className="text-xs whitespace-nowrap">ext. {p.ext}</span>}
              {transfer?.people.includes(p.id) && p.status === "available" && to !== p.id && (
                <button type="button" onClick={() => { setTo(p.id); setNote(""); setProblem(undefined); }} aria-label={`Transfer to ${p.name}`} className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"><PhoneForwarded className="size-3.5" /> Transfer</button>
              )}
              {transfer && to === p.id && (
                <div className="basis-full space-y-2">
                  <input autoFocus aria-label={`Note for ${p.name}`} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who's calling and why" className="w-full rounded-lg border bg-background px-3 py-2 text-base sm:text-sm" />
                  <p className="text-xs text-muted-foreground">{p.name} hears your note, then presses 1. If they don&apos;t, the call rings you again.</p>
                  {problem && <p role="alert" className="text-xs text-destructive">{problem}</p>}
                  <div className="flex gap-2">
                    <button type="button" disabled={sending} onClick={() => send(p.id, p.name)} className="flex-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">{sending ? "Sending…" : "Send call"}</button>
                    <button type="button" disabled={sending} onClick={() => setTo(undefined)} className="rounded-lg border px-3 py-2 text-xs">Cancel</button>
                  </div>
                </div>
              )}
            </li>
          )) : none) : shownProducts.length ? shownProducts.map((p) => (
            <li key={p.id} className="rounded-xl bg-muted/50 p-3 text-sm">
              <span className="flex justify-between gap-3"><span className="min-w-0 font-medium break-words">{p.name}</span>{p.price && <span className="shrink-0">{p.price}</span>}</span>
              {p.note && <span className="mt-0.5 block text-xs break-words text-muted-foreground">{p.note}</span>}
            </li>
          )) : none}
        </ul>
      </div>
    </div>
  );
}
