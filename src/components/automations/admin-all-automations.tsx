"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, Loader2, ShieldCheck, Workflow } from "lucide-react";
import { StatCard } from "@/components/admin/admin-ui";
import { CollectionView } from "@/components/collection/collection-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { reviewAutomation, turnOffAutomation, turnOnAutomation } from "@/lib/admin/actions/automation-review";
import { BLOCKS } from "@/lib/automations/blocks";
import type { AdminAutomationDetail, AdminAutomationRow } from "@/lib/automations/data";
import { automationSchema } from "@/lib/automations/schema";

// Admin → Automation → All workspaces: every automation on Redial with its
// 30-day numbers. Staff open one to read exactly what it sends, and can turn
// it off for abuse (paused, and its workspace can't switch it back on).

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Never");
const STATUS = { live: ["Live", "default"], paused: ["Paused", "outline"], draft: ["Draft", "secondary"] } as const;
const statusBadge = (a: AdminAutomationRow) => a.disabledAt
  ? <Badge variant="destructive">Turned off</Badge>
  : <Badge variant={STATUS[a.status][1]}>{STATUS[a.status][0]}{a.publishedVersion ? ` · v${a.publishedVersion}` : ""}</Badge>;
// Settings worth reading in full when checking for abuse: what is said to people.
const TEXT_KEYS = ["subject", "body", "message", "text", "prompt", "instructions"];

export function AdminAllAutomations({ items, canManage }: { items: AdminAutomationRow[]; canManage: boolean }) {
  const totals = items.reduce((t, a) => ({
    live: t.live + (a.status === "live" ? 1 : 0), entered: t.entered + a.entered, sent: t.sent + a.sent,
    failures: t.failures + a.stepFailures, off: t.off + (a.disabledAt ? 1 : 0),
  }), { live: 0, entered: 0, sent: 0, failures: 0, off: 0 });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Live automations" value={totals.live.toLocaleString()} hint={`of ${items.length.toLocaleString()}`} />
        <StatCard label="People entered" value={totals.entered.toLocaleString()} hint="Last 30 days" />
        <StatCard label="Texts and emails sent" value={totals.sent.toLocaleString()} hint="Last 30 days" />
        <StatCard label="Failed steps" value={totals.failures.toLocaleString()} hint="Last 30 days" />
        <StatCard label="Turned off by staff" value={totals.off.toLocaleString()} />
      </div>
      <CollectionView<AdminAutomationRow>
        items={items} getId={(a) => a.id} title={(a) => a.name} noun={["automation", "automations"]} storageKey="admin-all-automations" defaultView="table"
        empty="No automations anywhere yet."
        subtitle={(a) => `${a.workspaceName} · ${a.ownerName ?? a.ownerEmail ?? "Unknown owner"}`}
        media={() => <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted"><Workflow className="size-4" /></span>}
        badge={statusBadge}
        meta={(a) => <span className="text-xs text-muted-foreground tabular-nums">{a.entered} entered · {a.sent} sent · {a.stepFailures} failed</span>}
        searchText={(a) => [a.name, a.workspaceName, a.ownerName, a.ownerEmail, a.disabledReason].filter(Boolean).join(" ")}
        filters={[
          { id: "all", label: "All", test: () => true },
          { id: "live", label: "Live", test: (a) => a.status === "live" },
          { id: "failing", label: "Failing", test: (a) => a.stepFailures > 0 || a.failed > 0 },
          { id: "off", label: "Turned off", test: (a) => Boolean(a.disabledAt) },
          { id: "staff", label: "Redial's own", test: (a) => !a.workspaceId, group: "Whose" },
          { id: "workspaces", label: "Workspaces", test: (a) => Boolean(a.workspaceId), group: "Whose" },
        ]}
        date={(a) => a.lastRun ?? a.updatedAt}
        columns={[
          { id: "name", label: "Automation", sort: (a) => a.name.toLowerCase(), cell: (a) => <span className="font-medium">{a.name}</span> },
          { id: "workspace", label: "Workspace", sort: (a) => a.workspaceName.toLowerCase(), cell: (a) => <span className="text-muted-foreground">{a.workspaceName}</span> },
          { id: "owner", label: "Owner", sort: (a) => (a.ownerEmail ?? "").toLowerCase(), cell: (a) => <span className="text-muted-foreground">{a.ownerName ?? a.ownerEmail ?? "Unknown"}</span> },
          { id: "status", label: "Status", sort: (a) => (a.disabledAt ? "0" : a.status), cell: statusBadge },
          { id: "entered", label: "Entered (30d)", sort: (a) => a.entered, cell: (a) => <span className="tabular-nums">{a.entered}</span> },
          { id: "sent", label: "Sent (30d)", sort: (a) => a.sent, cell: (a) => <span className="tabular-nums">{a.sent}</span> },
          { id: "failures", label: "Failed steps", sort: (a) => a.stepFailures, cell: (a) => <span className={a.stepFailures ? "font-medium text-destructive tabular-nums" : "tabular-nums text-muted-foreground"}>{a.stepFailures}</span> },
          { id: "last", label: "Last run", sort: (a) => a.lastRun ?? "", cell: (a) => <span className="text-muted-foreground">{when(a.lastRun)}</span> },
        ]}
        preview={(a) => <Review row={a} canManage={canManage} />}
      />
    </div>
  );
}

function Review({ row, canManage }: { row: AdminAutomationRow; canManage: boolean }) {
  const router = useRouter();
  const [detail, setDetail] = useState<AdminAutomationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    void reviewAutomation(row.id).then((r) => { if (live) { setDetail(r.detail ?? null); setError(r.error ?? null); } });
    return () => { live = false; };
  }, [row.id]);

  const act = (run: () => Promise<{ ok?: string; error?: string }>) => start(async () => {
    const r = await run();
    setError(r.error ?? null);
    setNotice(r.ok ?? null);
    if (r.ok) { setReason(""); const fresh = await reviewAutomation(row.id); setDetail(fresh.detail ?? null); router.refresh(); }
  });

  // What to read: the live version if there is one, else the draft.
  const parsed = detail ? automationSchema.safeParse(detail.live ?? detail.draft) : null;
  const nodes = parsed?.success ? parsed.data.nodes : [];

  return (
    <div className="space-y-4 text-sm">
      <dl className="divide-y rounded-xl border px-3">
        {([["Workspace", row.workspaceName], ["Owner", [row.ownerName, row.ownerEmail].filter(Boolean).join(" · ") || "Unknown"],
          ["Status", detail?.version ? `${STATUS[row.status][0]}, version ${detail.version} (${when(detail.publishedAt)})` : "Draft, never published"],
          ["Last 30 days", `${row.entered} entered · ${row.active} in progress · ${row.sent} sent · ${row.stepFailures} failed ${row.stepFailures === 1 ? "step" : "steps"}`]] as const).map(([k, v]) => (
          <div key={k} className="grid grid-cols-[7rem_1fr] gap-2 py-1.5"><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>

      {notice && <p className="rounded-md bg-muted px-3 py-2">{notice}</p>}
      {error && <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-destructive">{error}</p>}

      {detail?.disabledAt ? (
        <div className="space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3">
          <p className="flex items-center gap-2 font-medium"><Ban className="size-4 text-destructive" /> Turned off {when(detail.disabledAt)}{detail.disabledBy ? ` by ${detail.disabledBy}` : ""}</p>
          <p>{detail.disabledReason}</p>
          {canManage && <Button size="sm" variant="outline" disabled={pending} onClick={() => act(() => turnOnAutomation(row.id))}><ShieldCheck /> Allow it again</Button>}
        </div>
      ) : canManage && detail ? (
        <div className="space-y-2 rounded-xl border p-3">
          <p className="font-medium">Turn off for abuse</p>
          <p className="text-xs text-muted-foreground">Pauses it, and its workspace can&apos;t switch it back on until staff allow it. They see the reason. People in it stay where they are. This is logged.</p>
          <Textarea value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Reason, for example: texts people who never opted in" aria-label="Reason" />
          <Button size="sm" variant="destructive" disabled={pending || !reason.trim()} onClick={() => act(() => turnOffAutomation(row.id, reason))}><Ban /> Turn off</Button>
        </div>
      ) : null}

      <section className="space-y-2">
        <h3 className="font-medium">{detail?.live ? "Live version" : "Draft"}</h3>
        {!detail ? (!error && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</p>)
          : nodes.length === 0 ? <p className="text-muted-foreground">No blocks.</p> : (
            <ol className="space-y-1.5">
              {nodes.map((n) => {
                const c = n.config as Record<string, unknown>;
                const texts = TEXT_KEYS.map((k) => [k, c[k]] as const).filter(([, v]) => typeof v === "string" && v.trim());
                return (
                  <li key={n.id} className="rounded-lg border px-3 py-2">
                    <p className="font-medium">{n.label || BLOCKS[n.type].label}{n.label && <span className="font-normal text-muted-foreground"> · {BLOCKS[n.type].label}</span>}</p>
                    {texts.map(([k, v]) => <p key={k} className="mt-1 whitespace-pre-wrap text-xs"><span className="text-muted-foreground capitalize">{k}: </span>{String(v)}</p>)}
                  </li>
                );
              })}
            </ol>
          )}
      </section>

      {detail && detail.failures.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-medium">Recent failures</h3>
          <ul className="space-y-1">
            {detail.failures.map((f, i) => (
              <li key={i} className="rounded-md border px-3 py-1.5 text-xs">
                <span className="text-muted-foreground">{when(f.at)} · {BLOCKS[f.type as keyof typeof BLOCKS]?.label ?? f.type}</span>
                {f.detail && <p>{f.detail}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
