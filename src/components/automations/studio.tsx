"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReactFlowProvider } from "@xyflow/react";
import { AlertTriangle, ArrowLeft, BarChart3, Ban, Braces, CheckCircle2, Download, FlaskConical, History, MoreHorizontal, Pause, Phone, PhoneCall, Play, Rocket, Sparkles, Upload, Users, Workflow } from "lucide-react";
import { AiBuilder } from "@/components/automations/ai-builder";
import { BlockLibrary } from "@/components/automations/block-library";
import { AutomationCanvas } from "@/components/automations/canvas";
import { ChoicesProvider } from "@/components/automations/choices";
import { ConfigPanel } from "@/components/automations/config-panel";
import { InsightsSheet } from "@/components/automations/insights-sheet";
import { PhoneTestCall } from "@/components/automations/phone-test-call";
import { BuilderProvider } from "@/components/flows/builder-context";
import { PeopleSheet } from "@/components/automations/people-sheet";
import { TestSheet } from "@/components/automations/test-sheet";
import { VersionsSheet } from "@/components/automations/versions-sheet";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Textarea } from "@/components/ui/textarea";
import { publishAutomation, saveAutomationDraft, setAutomationStatus } from "@/lib/automations/actions";
import { BLOCK_TYPES, BLOCKS, notRunning, type BlockType } from "@/lib/automations/blocks";
import { layout, newBlock, starter } from "@/lib/automations/build";
import { callKind } from "@/lib/automations/call-blocks";
import type { BuilderContext } from "@/lib/flows/data";
import type { AutomationDraft, Choices } from "@/lib/automations/data";
import { automationSchema, validateAutomation, type Automation } from "@/lib/automations/schema";
import { automationsBase } from "@/lib/automations/scope";
import { cn } from "@/lib/utils";

// Automations: block library, canvas and settings for one automation, with
// the Visual builder, Build with AI and JSON tabs. The draft saves itself a
// moment after each change; a copy is kept in this browser until the save
// goes through, so a lost connection doesn't lose work.

type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
type Tab = "visual" | "ai" | "json";
const backupKey = (id: string) => `automation-draft:${id}`;
const HANDLE = "w-1.5 bg-border transition-colors hover:bg-foreground/20 data-[separator=active]:bg-foreground/30";

function readDraft(d: AutomationDraft): Automation {
  const parsed = automationSchema.safeParse(d.draft);
  return parsed.success ? parsed.data : starter("blank", d.name);
}

const NO_CALL_CONTEXT: BuilderContext = { recordings: [], lines: [], directory: [], extensions: [], flows: [], automations: null };

export function AutomationStudio({ initial, choices, callContext = NO_CALL_CONTEXT }: { initial: AutomationDraft; choices: Choices; callContext?: BuilderContext }) {
  const router = useRouter();
  const [auto, setAuto] = useState<Automation>(() => readDraft(initial));
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("visual");
  const [save, setSave] = useState<SaveState>("saved");
  const [savedAt, setSavedAt] = useState(() => new Date(initial.updatedAt));
  const [restore, setRestore] = useState<Automation | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const [pending, start] = useTransition();
  const rev = useRef(initial.rev);
  const latest = useRef(auto);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const importRef = useRef<HTMLInputElement>(null);
  const scope = initial.workspace.id ? "workspace" : "staff";

  const { issues } = useMemo(() => validateAutomation(auto, scope), [auto, scope]);
  const errors = issues.filter((i) => i.level === "error").length;
  const selectedNode = auto.nodes.find((n) => n.id === selected) ?? null;
  // Blocks marked Soon can't go live yet (the publish dialog lists them).
  const soon = useMemo(() => [...new Set(auto.nodes.map((n) => notRunning(n)).filter(Boolean))].map((l) => `${l} isn't running yet. Change or remove it to publish.`), [auto.nodes]);
  // People can be added by hand only when the live version starts with "Added by hand".
  const liveManual = useMemo(() => { const p = automationSchema.safeParse(initial.published); return p.success && p.data.nodes.some((n) => n.type === "trigger.manual"); }, [initial.published]);
  const jumpTo = (node: string) => { setSelected(node); setFocus(node); setTab("visual"); };
  const published = useMemo(() => { const p = automationSchema.safeParse(initial.published); return p.success ? JSON.stringify(p.data) : null; }, [initial.published]);
  const changed = published !== null && published !== JSON.stringify(auto);

  // Unsaved work from an earlier visit, made on this same revision.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(backupKey(initial.id));
      const b = raw ? (JSON.parse(raw) as { rev: number; automation: unknown }) : null;
      const parsed = b && b.rev === initial.rev ? automationSchema.safeParse(b.automation) : null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- offering a local copy found after load
      if (parsed?.success && JSON.stringify(parsed.data) !== JSON.stringify(readDraft(initial))) setRestore(parsed.data);
      else if (raw) localStorage.removeItem(backupKey(initial.id));
    } catch { /* storage unavailable */ }
  }, [initial]);

  const change = useCallback((update: (a: Automation) => Automation) => {
    setAuto((a) => {
      const next = update(a);
      latest.current = next;
      try { localStorage.setItem(backupKey(initial.id), JSON.stringify({ rev: rev.current, automation: next })); } catch { /* storage unavailable */ }
      return next;
    });
    setSave((s) => (s === "conflict" ? s : "dirty"));
  }, [initial.id]);

  // Autosave a moment after the last change.
  useEffect(() => {
    if (save !== "dirty") return;
    const t = window.setTimeout(() => { queue.current = queue.current.then(async () => {
      setSave("saving");
      const sent = latest.current;
      const r = await saveAutomationDraft(initial.id, sent, rev.current).catch(() => ({ error: "offline" }) as const);
      if ("conflict" in r && r.conflict) { setSave("conflict"); return; }
      if ("error" in r && r.error) { setSave("error"); return; }
      if ("rev" in r && typeof r.rev === "number") rev.current = r.rev;
      setSavedAt(new Date());
      if (latest.current === sent) {
        try { localStorage.removeItem(backupKey(initial.id)); } catch { /* storage unavailable */ }
        setSave("saved");
      } else setSave("dirty");
    }); }, 1200);
    return () => window.clearTimeout(t);
  }, [save, auto, initial.id]);

  // After a failed save, try again every few seconds.
  useEffect(() => {
    if (save !== "error") return;
    const t = window.setTimeout(() => setSave("dirty"), 5000);
    return () => window.clearTimeout(t);
  }, [save]);

  const addBlock = useCallback((type: BlockType, pos?: [number, number]) => {
    const below = auto.nodes.find((n) => n.id === selected) ?? auto.nodes[auto.nodes.length - 1];
    const node = newBlock(type, auto.nodes.map((n) => n.id), pos ?? (below ? [below.pos[0], below.pos[1] + 180] : [0, 0]));
    change((a) => ({ ...a, nodes: [...a.nodes, node] }));
    setSelected(node.id);
    if (!pos) setFocus(node.id);
  }, [auto.nodes, selected, change]);

  function exportJson() {
    const href = URL.createObjectURL(new Blob([JSON.stringify(auto, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href, download: `${auto.name.replace(/[^\w-]+/g, "-").toLowerCase() || "automation"}.json` });
    a.click();
    URL.revokeObjectURL(href);
  }

  async function importJson(file: File | null) {
    if (!file) return;
    try {
      const parsed = automationSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "That file isn't a Redial automation.");
      change(() => arranged(parsed.data));
      setSelected(null);
      setNotice(`Imported "${parsed.data.name}". The previous draft is replaced; export first if you want to keep it.`);
    } catch (e) {
      setNotice(`Couldn't import that file: ${(e as Error).message}`);
    }
    if (importRef.current) importRef.current.value = "";
  }

  const toggleLive = () => start(async () => {
    const r = await setAutomationStatus(initial.id, initial.status === "live" ? "paused" : "live");
    setNotice(r.error ?? r.ok ?? null);
    router.refresh();
  });

  const status = save === "saving" ? "Saving…" : save === "dirty" ? "Unsaved changes" : save === "error" ? "Couldn't save. Retrying…"
    : save === "conflict" ? "Someone else changed this automation" : `Saved · ${savedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  // A phone call automation runs on calls (through its call tree), not on people.
  const phone = callKind(auto.nodes);
  const labels = Object.fromEntries(auto.nodes.map((n) => [n.id, n.label || BLOCKS[n.type].label]));
  const state = initial.publishedVersion
    ? `${initial.status === "paused" ? "Paused" : phone ? "Published" : "Live"}: version ${initial.publishedVersion}${changed ? " · draft has unpublished changes" : ""}`
    : "Not published yet";

  return (
    <ChoicesProvider value={choices}>
    <BuilderProvider value={callContext}>
    <div className="flex h-[calc(100dvh-2.875rem)] flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b px-4 py-2.5">
        <Button variant="ghost" size="icon-sm" nativeButton={false} render={<Link href={automationsBase(initial.workspace.id)} aria-label="All automations" />}><ArrowLeft /></Button>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Automations · {initial.workspace.name} · {state}</p>
          <p className="truncate font-semibold">{auto.name || "Untitled automation"}</p>
        </div>
        <span className={cn("rounded-full border px-2.5 py-1 text-xs", save === "error" || save === "conflict" ? "border-destructive/40 text-destructive" : "text-muted-foreground")} aria-live="polite">{status}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Popover>
            <PopoverTrigger render={<Button variant="outline" size="sm" />}>
              {issues.length ? <AlertTriangle className={errors ? "text-destructive" : "text-amber-500"} /> : <CheckCircle2 />}
              {issues.length ? `${issues.length} ${issues.length === 1 ? "issue" : "issues"}` : "No issues"}
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80">
              {issues.length ? (
                <ul className="max-h-80 space-y-1.5 overflow-y-auto">
                  {issues.map((i, k) => (
                    <li key={k}><button type="button" onClick={() => { if (i.node) { setSelected(i.node); setTab("visual"); } }} className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted">
                      <AlertTriangle className={cn("mt-0.5 size-3.5 shrink-0", i.level === "error" ? "text-destructive" : "text-amber-500")} />{i.message}
                    </button></li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted-foreground">No problems found.</p>}
            </PopoverContent>
          </Popover>
          {phone ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setCallOpen((o) => !o)}><Phone /> Test call</Button>
              {initial.callFlowId && <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/call-tree/${initial.callFlowId}`} />}><PhoneCall /> Lines and calls</Button>}
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" onClick={() => setTestOpen(true)}><FlaskConical /> Test</Button>
              <Button variant="outline" size="sm" onClick={() => setPeopleOpen(true)}><Users /> People</Button>
              <Button variant="outline" size="sm" onClick={() => setInsightsOpen(true)}><BarChart3 /> Insights</Button>
            </>
          )}
          <Button variant="outline" size="sm" onClick={() => setVersionsOpen(true)}><History /> Versions</Button>
          {initial.publishedVersion && (
            <Button variant="outline" size="sm" disabled={pending} onClick={toggleLive}>{initial.status === "paused" ? <><Play /> Resume</> : <><Pause /> Pause</>}</Button>
          )}
          <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={(e) => void importJson(e.target.files?.[0] ?? null)} />
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="icon-sm" aria-label="More" />}><MoreHorizontal /></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => change((a) => layout(a))}><Workflow /> Tidy up layout</DropdownMenuItem>
              <DropdownMenuItem onClick={() => importRef.current?.click()}><Upload /> Import JSON</DropdownMenuItem>
              <DropdownMenuItem onClick={exportJson}><Download /> Export JSON</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button size="sm" onClick={() => setPublishOpen(true)}><Rocket /> Publish</Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b bg-amber-500/10 px-4 py-1.5 text-xs">
        <span className="font-semibold">Preview</span>
        <span className="text-muted-foreground">{scope === "staff"
          ? "Admin automations run on Redial's own CRM: they text from Redial's number and email as Redial. Live ones really send, so use Test to try one on yourself first."
          : "Live automations really send: emails, texts, alerts and CRM changes. Use Test to try one on yourself first. Only Redial staff can see this page."}</span>
      </div>

      {initial.disabledReason && (
        <div className="flex flex-wrap items-center gap-2 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-sm">
          <Ban className="size-4 text-destructive" />
          <span><span className="font-semibold">Turned off by Redial:</span> {initial.disabledReason}. It can&apos;t go live until it&apos;s reviewed. Contact support if you think this is a mistake.</span>
        </div>
      )}

      {(restore || notice || save === "conflict") && (
        <div className="flex flex-wrap items-center gap-3 border-b bg-muted/50 px-4 py-2 text-sm">
          {save === "conflict" ? (
            <><span>Someone else saved this automation while you were editing. Reload to see their version; your changes stay in this browser until you do.</span>
              <Button size="sm" variant="outline" onClick={() => window.location.reload()}>Reload</Button></>
          ) : restore ? (
            <><span>You have unsaved changes from an earlier visit.</span>
              <Button size="sm" onClick={() => { change(() => restore); setRestore(null); }}>Restore them</Button>
              <Button size="sm" variant="ghost" onClick={() => { try { localStorage.removeItem(backupKey(initial.id)); } catch { /* storage unavailable */ } setRestore(null); }}>Discard</Button></>
          ) : (
            <><span>{notice}</span><Button size="sm" variant="ghost" onClick={() => setNotice(null)}>Dismiss</Button></>
          )}
        </div>
      )}

      <ResizablePanelGroup className="min-h-0 flex-1">
        <ResizablePanel defaultSize={260} minSize={200} maxSize={420} className="min-h-0">
          <BlockLibrary staff={scope === "staff"} phone={Boolean(phone)} onAdd={(t) => { addBlock(t); setTab("visual"); }} />
        </ResizablePanel>
        <ResizableHandle withHandle className={HANDLE} />
        <ResizablePanel minSize={360} className="relative min-h-0">
          <div className="absolute top-3 left-3 z-10 flex gap-1 rounded-lg border bg-background p-1 shadow-sm" role="tablist" aria-label="Editor">
            {([["visual", "Visual builder", Workflow], ["ai", "Build with AI", Sparkles], ["json", "JSON", Braces]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium", tab === id ? "bg-muted" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {tab === "visual" ? (
            <ReactFlowProvider>
              <AutomationCanvas automation={auto} issues={issues} selected={selected} focus={focus} onSelect={setSelected} onChange={change} onDropBlock={(t, p) => addBlock(t, p)} />
            </ReactFlowProvider>
          ) : tab === "ai" ? (
            <AiBuilder automation={auto} onApply={(a) => { change(() => a); setSelected(null); setTab("visual"); }} />
          ) : (
            <JsonEditor key={JSON.stringify(auto).length} automation={auto} onApply={(a) => { change(() => a); setTab("visual"); }} />
          )}
          {phone && callOpen && (
            <div className="pointer-events-none absolute right-3 bottom-3 z-20">
              <PhoneTestCall automationId={initial.id} saved={save === "saved"} labels={labels} onClose={() => setCallOpen(false)} onSelect={jumpTo} />
            </div>
          )}
        </ResizablePanel>
        <ResizableHandle withHandle className={HANDLE} />
        <ResizablePanel defaultSize={340} minSize={260} maxSize={560} className="min-h-0 overflow-y-auto">
          <ConfigPanel automation={auto} selected={selectedNode} issues={issues} onChange={change} onSelect={setSelected} />
        </ResizablePanel>
      </ResizablePanelGroup>

      <TestSheet open={testOpen} onOpenChange={setTestOpen} automationId={initial.id} automation={auto} onSelect={jumpTo} />
      <PeopleSheet open={peopleOpen} onOpenChange={setPeopleOpen} automationId={initial.id} live={initial.status === "live"} manual={liveManual} onSelect={jumpTo} />
      <InsightsSheet open={insightsOpen} onOpenChange={setInsightsOpen} automationId={initial.id}
        nodes={auto.nodes.map((n) => ({ id: n.id, label: n.label || BLOCKS[n.type].label }))} onSelect={jumpTo} />
      <VersionsSheet open={versionsOpen} onOpenChange={setVersionsOpen} automationId={initial.id} versions={initial.versions} paused={initial.status === "paused"} />
      <PublishDialog open={publishOpen} onOpenChange={setPublishOpen} id={initial.id} errors={[...issues.filter((i) => i.level === "error").map((i) => i.message), ...soon]}
        warnings={issues.length - errors} saved={save === "saved"} nextVersion={(initial.versions[0]?.version ?? 0) + 1} phone={Boolean(phone)} onDone={(m) => { setNotice(m); router.refresh(); }} />
    </div>
    </BuilderProvider>
    </ChoicesProvider>
  );
}

function PublishDialog({ open, onOpenChange, id, errors, warnings, saved, nextVersion, phone, onDone }: {
  open: boolean; onOpenChange: (o: boolean) => void; id: string; errors: string[]; warnings: number; saved: boolean; nextVersion: number; phone: boolean; onDone: (msg: string) => void;
}) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <DialogContent title={`Publish version ${nextVersion}`} description={phone ? "The published version is what answers. You can keep editing the draft and publish again, pause it, or roll back." : "The published version is what runs. You can keep editing the draft and publish again, pause it, or roll back."} className="max-w-lg">
          {errors.length > 0 ? (
            <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4 text-destructive" /> Fix these first</p>
              <ul className="list-disc space-y-0.5 pl-5 text-xs">{errors.slice(0, 8).map((e, i) => <li key={i}>{e}</li>)}</ul>
            </div>
          ) : (
            <>
              <label className="block space-y-1.5"><span className="text-sm font-medium">What changed <span className="font-normal text-muted-foreground">(optional)</span></span>
                <Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Added a reminder text" />
              </label>
              {warnings > 0 && <p className="text-xs text-muted-foreground">{warnings} {warnings === 1 ? "warning" : "warnings"}: people stop at outputs that aren&apos;t connected.</p>}
              <p className="text-xs text-muted-foreground">{phone
                ? "This publishes its call tree. Lines already answering with it use the new version right away; choose lines in Lines and calls."
                : "Once it's live, people who match the trigger enter it and the messages really go out."}</p>
            </>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button disabled={pending || errors.length > 0 || !saved} onClick={() => start(async () => {
              const r = await publishAutomation(id, note);
              if (r.error) { setError(r.error); return; }
              onOpenChange(false);
              setNote("");
              onDone(phone ? `Published version ${r.version}. Choose which lines answer with it in Lines and calls.` : `Published version ${r.version}. It's live.`);
            })}><Rocket /> {!saved ? "Saving…" : pending ? "Publishing…" : "Publish"}</Button>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}

// The whole automation as JSON, for copying, pasting and bulk edits.
function JsonEditor({ automation, onApply }: { automation: Automation; onApply: (a: Automation) => void }) {
  const [text, setText] = useState(() => JSON.stringify(automation, null, 2));
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex h-full flex-col gap-3 bg-muted/40 p-4 pt-16">
      <Textarea spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} className="min-h-0 flex-1 resize-none bg-background font-mono text-xs" aria-label="Automation JSON" />
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={() => {
          try {
            const parsed = automationSchema.safeParse(JSON.parse(text));
            if (!parsed.success) throw new Error(parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
            setError(null);
            onApply(arranged(parsed.data));
          } catch (e) { setError((e as Error).message); }
        }}>Apply JSON</Button>
        <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard?.writeText(text); }}>Copy</Button>
        <span className="text-xs text-muted-foreground">{automation.nodes.length} {automation.nodes.length === 1 ? "block" : "blocks"} · {BLOCK_TYPES.length} block types available</span>
        {error && <p className="w-full text-xs text-destructive">{error}</p>}
      </div>
    </div>
  );
}

/** JSON written by hand often has no positions: lay it out when blocks would sit on top of each other. */
function arranged(a: Automation): Automation {
  return new Set(a.nodes.map((n) => n.pos.join(","))).size < a.nodes.length ? layout(a) : a;
}
