import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AssistantForm } from "@/components/redial/assistant/assistant-form";
import { GuidedSetup } from "@/components/redial/assistant/guided-setup";
import { TryItLive } from "@/components/redial/assistant/try-it-live";
import { LinkTabs } from "@/components/shell/link-tabs";
import { PageTitle } from "@/components/shell/page-title";
import { getMyProfile, requireUser } from "@/lib/data";
import { lineDetail, lineProtectionData, myLines } from "@/lib/redial/data";
import { CATEGORY_LABEL, STATUS_LABEL, allows, type Call } from "@/lib/redial/types";
import { cn } from "@/lib/utils";

export const metadata = { title: "Your AI Call Assistant · Redial" };

const TABS = [
  { id: "setup", label: "Setup" },
  { id: "configuration", label: "Configuration" },
  { id: "speech", label: "Speech" },
  { id: "calls", label: "Call logs" },
  { id: "insights", label: "Insights" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const pretty = (n: string | null | undefined) => (n ? n.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3") : "No caller ID");
// Calls the assistant answered (not ones that rang straight through or went out).
const handled = (c: Call) => c.direction !== "outbound" && (Boolean(c.ai_seconds) || ["screening", "connecting", "connected", "message", "completed"].includes(c.status));
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const length = (s: number | null | undefined) => (s ? (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`) : "");

// Your AI Call Assistant: its own space, apart from the Dialpad (linked up top).
export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ line?: string; tab?: string }> }) {
  await requireUser();
  const [{ line: lineId, tab }, lines, profile] = await Promise.all([searchParams, myLines(), getMyProfile()]);
  if (!lines.length) redirect("/setup");
  const managed = lines.filter((l) => allows(l.access, "manage_rules"));
  const line = managed.find((l) => l.id === lineId) ?? managed[0];
  // New assistants start on guided setup; set-up ones on their settings.
  const fresh = !line?.greeting?.trim() && !line?.about?.trim();
  const start: Tab = fresh ? "setup" : "configuration";
  const current: Tab = TABS.find((t) => t.id === tab)?.id ?? start;
  const ownerFirst = profile.fullName?.trim().split(/\s+/)[0] ?? "you";
  const lineQuery = lineId && line ? `&line=${line.id}` : "";
  const calls = line && (current === "calls" || current === "insights") ? (await lineDetail(line.id, line.access)).calls.filter(handled) : [];
  const protection = line?.access.owner && current === "configuration" ? (await lineProtectionData(line.id)).settings.enabled : false;

  return (
    <div className="w-full space-y-6 px-4 pt-4 pb-6 sm:px-6 lg:px-8 2xl:px-10">
      <PageTitle title="Your AI Call Assistant">
        <p>Your assistant answers your Redial line, screens callers and takes messages. Set who it is, what it says and how it sounds.</p>
      </PageTitle>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" className="-ml-2" nativeButton={false} render={<Link href="/agents/ai" />}><ArrowLeft /> AI Agents</Button>
        <div className="flex flex-wrap items-center gap-2">
          {managed.length > 1 && (
            <nav aria-label="Lines" className="flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1">
              {managed.map((l) => (
                <Link key={l.id} href={`/agents/ai/assistant?tab=${current}&line=${l.id}`}
                  className={cn("rounded-md px-2.5 py-1 text-xs font-medium", l.id === line?.id ? "bg-card shadow-sm" : "text-muted-foreground")}>{l.label}</Link>
              ))}
            </nav>
          )}
          {line?.access.owner && <TryItLive lineId={line.id} name={line.assistant_name} />}
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={line ? `/calls?line=${line.id}` : "/calls"} />}><Phone /> Open Dialpad</Button>
        </div>
      </div>

      {!line ? (
        <p className="rounded-2xl border p-4 text-sm text-muted-foreground">Only a line&apos;s owner can change its assistant. You can still see its calls in the Dialpad.</p>
      ) : (
        <>
          <LinkTabs label="Assistant" tabs={TABS.map((t) => ({ href: `/agents/ai/assistant?tab=${t.id}${lineQuery}`, label: t.label, defaultTab: t.id === start }))} />
          {current === "setup" && <GuidedSetup key={line.id} line={line} ownerFirst={ownerFirst} dialpad={`/calls?line=${line.id}`} allSettings={`/agents/ai/assistant?tab=configuration${lineQuery}`} />}
          {(current === "configuration" || current === "speech") && <AssistantForm key={`${line.id}-${current}`} line={line} ownerFirst={ownerFirst} section={current} protection={protection} />}
          {current === "calls" && <CallLog calls={calls} lineId={line.id} />}
          {current === "insights" && <Insights calls={calls} />}
        </>
      )}
    </div>
  );
}

function CallLog({ calls, lineId }: { calls: Call[]; lineId: string }) {
  if (!calls.length) return <p className="rounded-2xl border p-6 text-center text-sm text-muted-foreground">No calls yet. When your assistant answers a call, it shows up here with who called and why.</p>;
  return (
    <ul className="divide-y rounded-2xl border">
      {calls.slice(0, 100).map((c) => (
        <li key={c.id}>
          <Link href={`/calls?line=${lineId}&call=${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted/40">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{c.caller_name ?? c.caller_id_name ?? pretty(c.from_number)}</span>
              <span className="block truncate text-sm text-muted-foreground">{c.purpose ?? c.summary ?? c.reason ?? "No reason given"}</span>
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{STATUS_LABEL[c.status]}</span>
            <span className="text-right text-sm whitespace-nowrap text-muted-foreground tabular-nums">{when(c.started_at)}{c.duration_seconds ? ` · ${length(c.duration_seconds)}` : ""}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function lastDays(calls: Call[], days: number) {
  const since = Date.now() - days * 86400_000;
  return calls.filter((c) => new Date(c.started_at).getTime() >= since);
}

function Insights({ calls }: { calls: Call[] }) {
  const recent = lastDays(calls, 30);
  const timed = recent.filter((c) => c.duration_seconds);
  const avg = timed.length ? Math.round(timed.reduce((a, c) => a + (c.duration_seconds ?? 0), 0) / timed.length) : 0;
  const stats = [
    { label: "Calls answered", value: recent.length },
    { label: "Messages taken", value: recent.filter((c) => c.status === "message").length },
    { label: "Put through to you", value: recent.filter((c) => c.status === "connected").length },
    { label: "Likely spam", value: recent.filter((c) => c.category === "spam").length },
    { label: "Average call", value: avg ? length(avg) : "–" },
  ];
  const kinds = Object.entries(CATEGORY_LABEL).map(([k, label]) => ({ label, n: recent.filter((c) => c.category === k).length })).filter((k) => k.n);
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">The last 30 days.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">{s.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{s.value}</p>
          </div>
        ))}
      </div>
      {kinds.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-base font-semibold">Who called</h2>
          <ul className="flex flex-wrap gap-2">
            {kinds.map((k) => <li key={k.label} className="rounded-full border px-3 py-1 text-sm">{k.label} <span className="text-muted-foreground tabular-nums">{k.n}</span></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
