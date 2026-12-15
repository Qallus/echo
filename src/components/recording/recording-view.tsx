"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  ArrowRightLeft, Briefcase, CalendarPlus, ChevronRight, Download, FileCode, FileText, Flag, Lock, MoreHorizontal, Palette, Plus, RotateCcw, Share2, Sparkles, StickyNote, ThumbsDown, ThumbsUp, Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusTag } from "@/components/recordings-table";
import { AskPanel } from "@/components/recording/ask-panel";
import { AudioBar } from "@/components/recording/audio-bar";
import { requestTranscription, TranscribeButton, Transcribing, TranscriptionFailed } from "@/components/recording/transcribe";
import { DatesCard } from "@/components/recording/dates-card";
import { SummaryVisual } from "@/components/recording/summary-visual";
import { Transcript } from "@/components/recording/transcript";
import { EventDialog, blankDraft, type EventDraft } from "@/components/calendar/event-dialog";
import { itemsFor } from "@/lib/visuals";
import { TemplatePicker } from "@/components/recording/template-picker";
import { ShareDialog } from "@/components/share/share-dialog";
import { LocalDate } from "@/components/local-date";
import { RecordingLinks } from "@/components/recording/recording-links";
import { SendToPlan } from "@/components/recording/send-to-plan";
import { MarkdownTab } from "@/components/recording/markdown-tab";
import { markdownFilename, recordingMarkdown } from "@/lib/recording-markdown";
import { exportRecordings, moveRecordings, toggleActionItem } from "@/lib/actions";
import { formatClock, formatDuration, spaceLabel } from "@/lib/format";
import type { PersonCard, Recording, RecordingDetail, Workspace } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  detail: RecordingDetail; list: Recording[]; space: Workspace; moveTargets: Workspace[];
  audioSrc: string | null; processingError: string | null; people: PersonCard[]; plans?: { id: string; name: string }[];
};

export function RecordingView({ detail, list, space, moveTargets, audioSrc, processingError, people, plans = [] }: Props) {
  const { recording: r, segments, highlights, summary } = detail;
  const [eventDraft, setEventDraft] = useState<EventDraft | null>(null);
  const [moving, startMove] = useTransition();
  const [moveError, setMoveError] = useState<string>();
  const router = useRouter();
  const [retranscribing, startRetranscribe] = useTransition();
  const transcribeAgain = () => {
    if (!confirm("Transcribe this recording again? The transcript, AI highlights, action items and summary are replaced (the summary uses Adaptive). Your own notes and flags are kept.")) return;
    startRetranscribe(async () => {
      const err = await requestTranscription(r.id);
      setMoveError(err ?? undefined);
      if (!err) router.refresh();
    });
  };
  const [exporting, startExport] = useTransition();
  const exportText = () =>
    startExport(async () => {
      const { filename, text } = await exportRecordings([r.id]);
      const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
      Object.assign(document.createElement("a"), { href: url, download: filename }).click();
      URL.revokeObjectURL(url);
    });
  const exportMarkdown = () => {
    const md = recordingMarkdown(detail, undefined, spaceLabel(space));
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: markdownFilename(r.title, r.createdAt) }).click();
    URL.revokeObjectURL(url);
  };
  const move = (to: Workspace) =>
    startMove(async () => {
      const res = await moveRecordings([r.id], to.id);
      setMoveError(res.errors[0]);
    });
  // Ask Echo: a side panel open by default from lg up; below lg a full-screen
  // overlay opened on demand (separate state, so server and client markup match).
  const [askOpen, setAskOpen] = useState(true);
  const [mobileAsk, setMobileAsk] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [vote, setVote] = useState<"up" | "down" | null>(null);

  return (
    <div className="flex h-[calc(100svh-3rem-var(--bottom-nav))] md:h-svh">
      {/* File list column */}
      <nav className="hidden w-64 shrink-0 overflow-y-auto border-r xl:block">
        {list.map((f) => (
          <Link key={f.id} href={`/recordings/${f.id}`}
            className={cn("block border-b px-4 py-3 hover:bg-muted/60", f.id === r.id && "bg-muted")}>
            <div className="truncate text-sm font-medium">{f.title}</div>
            <div className="text-xs text-muted-foreground"><LocalDate iso={f.createdAt} short /> · {formatDuration(f.durationSec)}</div>
            <StatusTag status={f.status} />
          </Link>
        ))}
      </nav>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b px-3 py-2.5 text-sm sm:px-4">
          <Link href={`/library/space/${space.id}`} aria-label={spaceLabel(space)} className="flex shrink-0 items-center gap-1.5 text-muted-foreground hover:text-foreground">
            {space.isPersonal ? <Lock className="size-3.5" /> : <Briefcase className="size-3.5" />}
            <span className="hidden sm:inline">{spaceLabel(space)}</span>
          </Link>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 truncate font-medium">{r.title}</span>
          <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
            {moveError && <span className="mr-2 text-xs text-destructive">{moveError}</span>}
            {moveTargets.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="sm" disabled={moving} aria-label="Move" />}>
                  <ArrowRightLeft /> <span className="hidden sm:inline">{moving ? "Moving…" : "Move"}</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Move to</DropdownMenuLabel>
                    {moveTargets.map((w) => (
                      <DropdownMenuItem key={w.id} onClick={() => move(w)}>
                        {w.isPersonal ? <Lock /> : <Briefcase />}
                        <span className="truncate">{w.isPersonal ? "Personal (only you)" : `${w.name} (team)`}</span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button variant="outline" size="sm" aria-label="Share" onClick={() => setShareOpen(true)}><Share2 /> <span className="hidden sm:inline">Share</span></Button>
            <ShareDialog recordingId={r.id} open={shareOpen} onOpenChange={setShareOpen} canManage={space.role === "owner" || space.role === "admin"} />
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Export" />}><Download /></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem render={<Link href={`/recordings/${r.id}/report`} />}><FileText /> Branded summary (PDF)</DropdownMenuItem>
                <DropdownMenuItem disabled={exporting} onClick={exportText}><FileText /> {exporting ? "Exporting…" : "Transcript and summary (.txt)"}</DropdownMenuItem>
                <DropdownMenuItem onClick={exportMarkdown}><FileCode /> Markdown (.md)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="More" />}><MoreHorizontal /></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={!audioSrc || r.status === "processing" || retranscribing} onClick={transcribeAgain}>
                  <RotateCcw /> {retranscribing ? "Starting…" : "Transcribe again"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="ghost" size="icon-sm" aria-label="Ask Echo" className="lg:hidden" onClick={() => setMobileAsk(true)}><Sparkles /></Button>
            {!askOpen && <Button variant="ghost" size="sm" className="hidden lg:inline-flex" onClick={() => setAskOpen(true)}><Sparkles /> Ask Echo</Button>}
          </div>
        </header>
        <RecordingLinks key={r.id} recordingId={r.id} />

        <Tabs defaultValue={summary && r.status !== "processing" ? "summary" : "transcript"} className="min-h-0 flex-1 gap-0">
          <div className="flex items-center gap-2 border-b px-4 py-2 sm:px-6">
            <TabsList variant="line">
              <TabsTrigger value="transcript">Transcript</TabsTrigger>
              <TabsTrigger value="highlights">Highlights</TabsTrigger>
              <TabsTrigger value="summary">Summary</TabsTrigger>
              <TabsTrigger value="markdown">Markdown</TabsTrigger>
            </TabsList>
            {segments.length > 0 && (
              <Button variant="secondary" size="icon-sm" aria-label="Choose a template" title="Choose a template"
                onClick={() => setPickerOpen(true)}><Plus /></Button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto">
            <div className="w-full py-6 sm:py-8 px-4 sm:px-6 lg:px-8 2xl:px-10">
              <TabsContent value="transcript" className="space-y-5">
                {r.status === "processing" ? <Transcribing /> : r.status === "failed" && !segments.length ? (
                  <TranscriptionFailed recordingId={r.id} message={processingError} />
                ) : segments.length ? (
                  <Transcript recordingId={r.id} segments={segments} speakers={detail.speakers} owner={detail.owner} people={people} />
                ) : audioSrc ? (
                  <div className="flex flex-col items-center gap-3 py-20 text-sm text-muted-foreground">
                    No transcript yet
                    <TranscribeButton recordingId={r.id} />
                  </div>
                ) : <Empty label="No transcript yet. This recording has no audio to transcribe." />}
              </TabsContent>

              <TabsContent value="highlights" className="space-y-8">
                <DatesCard dates={summary?.dates ?? []} events={detail.events} recordingId={r.id} workspace={space} />
                {highlights.length ? (
                  <>
                    <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Recording highlights</h2>
                    {highlights.map((h, i) => (
                      <article key={h.id ?? i} className="grid grid-cols-[4.5rem_1fr] gap-3 sm:grid-cols-[5.5rem_1fr] sm:gap-5">
                        <span className="flex items-start gap-1.5 pt-1 text-sm tabular-nums text-muted-foreground">
                          {h.kind === "ai" ? <Sparkles className="mt-0.5 size-3.5 shrink-0" /> : h.kind === "flag" ? <Flag className="mt-0.5 size-3.5 shrink-0" /> : <StickyNote className="mt-0.5 size-3.5 shrink-0" />}
                          {formatClock(h.startSec)}
                        </span>
                        <div className="space-y-2">
                          <p className={cn(h.kind === "ai" ? "text-lg leading-snug font-medium" : "text-base")}>{h.title || h.text}</p>
                          {!!h.bullets?.length && (
                            <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-foreground/85">{h.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
                          )}
                          {h.kind !== "ai" && <p className="text-xs text-muted-foreground">{h.kind === "flag" ? "Flagged during the recording" : "Your note"}</p>}
                          <Button variant="ghost" size="xs" className="-ml-2 text-muted-foreground" onClick={() => setEventDraft({ ...blankDraft(space.id), recordingId: r.id, title: (h.title || h.text).slice(0, 200), notes: h.bullets?.join("\n") ?? "" })}>
                            <CalendarPlus /> Add to calendar
                          </Button>
                        </div>
                      </article>
                    ))}
                  </>
                ) : segments.length ? (
                  <Empty label="No highlights yet. Pick a template to generate them." action="Generate highlights" onAction={() => setPickerOpen(true)} />
                ) : <Empty label="No highlights yet" />}
              </TabsContent>

              <TabsContent value="summary">
                {summary ? (
                  <div className="space-y-10">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">{summary.template}{summary.model && ` · ${summary.model}`}{summary.language && summary.language !== "English" && ` · ${summary.language}`}</p>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/recordings/${r.id}/report`} />}><Palette /> Branded summary</Button>
                        <Button variant="outline" size="sm" onClick={() => setPickerOpen(true)}><Wand2 /> Change template</Button>
                      </div>
                    </div>
                    <Section title="Overview"><p className="leading-relaxed">{summary.overview}</p></Section>
                    {summary.sections?.filter((s) => s.bullets.length).map((s) => (
                      <Section key={s.heading} title={s.heading}>
                        <ul className="list-disc space-y-1.5 pl-5">{s.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
                      </Section>
                    ))}
                    {!summary.sections?.length && (
                      <Section title="Key points">
                        <ul className="list-disc space-y-1.5 pl-5">{summary.keyPoints.map((k) => <li key={k}>{k}</li>)}</ul>
                      </Section>
                    )}
                    <Section title="Action items">
                      <div className="space-y-6">
                        <SendToPlan plans={plans} items={summary.actionGroups.flatMap((g) => g.items.map((i) => ({ id: i.id, text: i.text, owner: g.owner })))} />
                        {summary.actionGroups.map((g) => (
                          <div key={g.owner} className="space-y-2">
                            <div className="font-medium">@{g.owner} {g.role && <span className="font-normal text-muted-foreground">({g.role})</span>}</div>
                            {g.items.map((it) => {
                              const checked = done[it.id] ?? it.done;
                              return (
                                <label key={it.id} className="flex cursor-pointer items-start gap-3">
                                  <Checkbox className="mt-0.5" checked={checked} onCheckedChange={(v) => {
                                    setDone((d) => ({ ...d, [it.id]: !!v }));
                                    toggleActionItem(it.id, !!v).catch(() => setDone((d) => ({ ...d, [it.id]: !v })));
                                  }} />
                                  <span className={cn(checked && "text-muted-foreground line-through")}>{it.text}</span>
                                </label>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </Section>
                    <DatesCard dates={summary.dates ?? []} events={detail.events} recordingId={r.id} workspace={space} />
                    <Section title="Visual">
                      <SummaryVisual recordingId={r.id} initial={summary.visual ?? null} root={summary.mindMap.root} branches={summary.mindMap.branches}
                        items={itemsFor(summary.mindMap.items ?? [], summary.mindMap.branches, summary.actionGroups.flatMap((g) => g.items.map((i) => ({ text: i.text, done: i.done, owner: g.owner }))))} />
                    </Section>
                    <div className="flex gap-2 border-t pt-6">
                      <Button variant={vote === "up" ? "secondary" : "outline"} size="sm" onClick={() => setVote("up")}><ThumbsUp /> Good</Button>
                      <Button variant={vote === "down" ? "secondary" : "outline"} size="sm" onClick={() => setVote("down")}><ThumbsDown /> Bad</Button>
                    </div>
                  </div>
                ) : segments.length ? (
                  <Empty label="No summary yet" action="Generate summary" onAction={() => setPickerOpen(true)} />
                ) : <Empty label="No summary yet. Transcribe the recording first." />}
              </TabsContent>

              <TabsContent value="markdown">
                <MarkdownTab detail={detail} workspace={spaceLabel(space)} />
              </TabsContent>
            </div>
          </div>
        </Tabs>

        <AudioBar duration={r.durationSec} src={audioSrc} />
      </div>

      {eventDraft && <EventDialog draft={eventDraft} workspaces={[space]} onClose={() => setEventDraft(null)} />}
      <TemplatePicker recordingId={r.id} open={pickerOpen} onOpenChange={setPickerOpen} current={summary?.template} />

      {(askOpen || mobileAsk) && (
        <AskPanel
          recordingId={r.id}
          onClose={() => { setAskOpen(false); setMobileAsk(false); }}
          className={mobileAsk ? "fixed inset-0 z-50 w-full border-l-0 lg:static lg:z-auto lg:w-96 lg:border-l" : "hidden lg:flex"}
        />
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <div className="text-sm">{children}</div>
    </section>
  );
}

function Empty({ label, action, onAction }: { label: string; action?: string; onAction?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 py-20 text-center text-sm text-muted-foreground">
      {label}
      {action && <Button size="sm" onClick={onAction}><Wand2 /> {action}</Button>}
    </div>
  );
}
