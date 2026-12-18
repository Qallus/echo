import type { SupabaseClient } from "@supabase/supabase-js";
import { StatRow, StatTile } from "@/components/admin/crm/crm-kit";
import { BarChart } from "@/components/admin/bar-chart";
import { ReportGrid } from "@/components/admin/analytics/report-grid";
import { ga4Config, type Ga4Dimension } from "@/lib/analytics/ga4";
import type { Analytics } from "@/lib/analytics/report";
import { SyncButton } from "./controls";

type Day = { day: string; active_users: number; new_users: number; sessions: number; engaged_sessions: number; page_views: number; session_seconds: number; key_events: number; synced_at: string };
type Row = { dimension: Ga4Dimension; value: string; users: number; sessions: number; count: number };

const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : "—");
const duration = (s: number) => (s ? `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, "0")}s` : "—");

function top(rows: Row[], dimension: Ga4Dimension, limit = 25) {
  const m = new Map<string, { value: string; users: number; sessions: number; count: number }>();
  for (const r of rows) {
    if (r.dimension !== dimension) continue;
    const g = m.get(r.value) ?? { value: r.value, users: 0, sessions: 0, count: 0 };
    g.users += r.users; g.sessions += r.sessions; g.count += r.count;
    m.set(r.value, g);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || b.users - a.users).slice(0, limit);
}

// Google Analytics 4, copied in by the daily sync. Only visitors who accepted
// analytics cookies are counted, so these numbers run below the site's own.
export async function GoogleAnalyticsTab({ supabase, a, since, until, canSync }: { supabase: SupabaseClient; a: Analytics; since: string; until: string; canSync: boolean }) {
  const cfg = await ga4Config();
  const [{ data: days, error }, { data: rows }] = await Promise.all([
    supabase.from("ga4_daily").select("*").gte("day", since).lte("day", until).order("day"),
    supabase.from("ga4_rows").select("dimension, value, users, sessions, count").gte("day", since).lte("day", until).limit(100000),
  ]);
  const list = (days ?? []) as Day[];
  const r = (rows ?? []) as Row[];
  const sum = (k: keyof Day) => list.reduce((n, d) => n + Number(d[k] ?? 0), 0);
  const users = sum("active_users"), sessions = sum("sessions"), engaged = sum("engaged_sessions");
  const avg = sessions ? list.reduce((n, d) => n + Number(d.session_seconds) * d.sessions, 0) / sessions : 0;
  const synced = list.reduce((t, d) => (d.synced_at > t ? d.synced_at : t), "");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/30 p-3 text-sm">
        <span className="text-muted-foreground">
          {cfg.key ? <>Property <span className="font-medium text-foreground">{cfg.property}</span>, read by <span className="font-medium text-foreground">{cfg.email}</span> (a Viewer in Google Analytics). Copied every 6 hours{synced && <>; last {new Date(synced).toLocaleString()}</>}. Only visitors who accept analytics cookies are counted.</>
            : <>Not connected yet: add Redial&apos;s Google service account key in Admin → Settings → Integrations → Google Workspace, then add its email as a Viewer in Google Analytics.</>}
        </span>
        {canSync && cfg.key && <SyncButton source="ga4" />}
      </div>
      {error ? <p className="text-sm text-muted-foreground">Run <code>supabase/migrations/20261231180000_ga4_analytics.sql</code> to turn this on.</p> : !list.length ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No Google Analytics data for this period yet.{canSync && cfg.key && " Click Sync now."}</p>
      ) : (
        <>
          <StatRow>
            <StatTile label="Users" value={users.toLocaleString()} hint="Added up by day" />
            <StatTile label="New users" value={sum("new_users").toLocaleString()} />
            <StatTile label="Sessions" value={sessions.toLocaleString()} />
            <StatTile label="Engagement rate" value={pct(engaged, sessions)} hint="Sessions over 10s, 2+ pages or a key event" />
            <StatTile label="Average session" value={duration(avg)} />
            <StatTile label="Key events" value={sum("key_events").toLocaleString()} />
          </StatRow>
          <p className="text-xs text-muted-foreground">
            The site&apos;s own cookie-free analytics counted {a.totals.visitors.toLocaleString()} visitors and {a.totals.sessions.toLocaleString()} sessions in the same period, so Google Analytics saw about {pct(sessions, a.totals.sessions)} of sessions.
          </p>
          <BarChart title="Users by day" unit="count" by="day" points={list.map((d) => ({ bucket: d.day, value: d.active_users }))} />
          <div className="grid gap-8 xl:grid-cols-2">
            <ReportGrid id="ga4-pages" title="Pages" columns={[{ key: "value", label: "Page" }, { key: "count", label: "Views", format: "count", bar: true }, { key: "users", label: "Users", format: "count" }, { key: "sessions", label: "Sessions", format: "count" }]} rows={top(r, "page")} />
            <ReportGrid id="ga4-sources" title="Sources" note="source / medium" columns={[{ key: "value", label: "Source" }, { key: "sessions", label: "Sessions", format: "count", bar: true }, { key: "users", label: "Users", format: "count" }, { key: "count", label: "Key events", format: "count" }]} rows={top(r, "source").sort((x, y) => y.sessions - x.sessions)} />
            <ReportGrid id="ga4-countries" title="Countries" columns={[{ key: "value", label: "Country" }, { key: "users", label: "Users", format: "count", bar: true }, { key: "sessions", label: "Sessions", format: "count" }, { key: "count", label: "Engaged", format: "count" }]} rows={top(r, "country").sort((x, y) => y.users - x.users)} />
            <ReportGrid id="ga4-cities" title="Cities" columns={[{ key: "value", label: "City" }, { key: "users", label: "Users", format: "count", bar: true }, { key: "sessions", label: "Sessions", format: "count" }, { key: "count", label: "Engaged", format: "count" }]} rows={top(r, "city").sort((x, y) => y.users - x.users)} />
            <ReportGrid id="ga4-devices" title="Devices" columns={[{ key: "value", label: "Device" }, { key: "users", label: "Users", format: "count", bar: true }, { key: "sessions", label: "Sessions", format: "count" }, { key: "count", label: "Engaged", format: "count" }]} rows={top(r, "device").sort((x, y) => y.users - x.users)} />
            <ReportGrid id="ga4-events" title="Events" note="sign_up, generate_lead, begin_checkout and click_to_call come from the site" columns={[{ key: "value", label: "Event" }, { key: "count", label: "Times", format: "count", bar: true }, { key: "users", label: "Users", format: "count" }]} rows={top(r, "event")} />
          </div>
        </>
      )}
    </div>
  );
}
