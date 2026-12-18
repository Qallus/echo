import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { METRICS } from "@/lib/admin/metrics";
import { RANGES, rangeDates, type RangeId } from "@/lib/admin/ranges";
import { REPORTS, reportDef } from "@/lib/admin/reports";
import { loadOrganization } from "@/lib/settings/organization";
import type { McpContext } from "../auth";
import { ToolError, defineTool } from "../audit";
import { check, found } from "./shared";

// Reports, analytics and the waitlist export: the same numbers as Admin ->
// Reports and Analytics (public.admin_report / admin_series), counted in the
// organization's time zone. Read-only.

const rangeArg = z.enum(["custom", ...RANGES.map((r) => r.id)] as [RangeId, ...RangeId[]]).default("30d");
const dates = { since: z.iso.date().optional().describe("For range custom"), until: z.iso.date().optional().describe("For range custom") };

async function period(ctx: McpContext, range: RangeId, since?: string, until?: string) {
  if (range === "custom" && (!since || !until || since > until)) throw new ToolError("A custom range needs since and until (YYYY-MM-DD), with since first.");
  const org = await loadOrganization(ctx.supabase);
  return { ...rangeDates(range, org.timezone, { since, until }), timezone: org.timezone };
}

const csvCell = (v: unknown) => {
  const s = Array.isArray(v) ? v.join(" ") : v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function registerInsightTools(server: McpServer, ctx: McpContext, perms: string[]) {
  const base = { prefix: "", risk: "read" as const };
  const reports = REPORTS.filter((r) => perms.includes(r.needs));
  const metrics = METRICS.filter((m) => !m.needs || perms.includes(m.needs));

  if (perms.includes("analytics.view") && reports.length) {
    defineTool(server, ctx, "reports_run", {
      ...base, domain: "reports", title: "Run a report",
      description: `Runs a report from Admin -> Reports, or a saved report by saved_report_id. Money is in cents. Reports: ${reports.map((r) => `${r.kind} (${r.description})`).join(" ")}`,
      inputSchema: z.object({
        kind: z.enum(reports.map((r) => r.kind) as [string, ...string[]]).optional(), saved_report_id: z.uuid().optional(), range: rangeArg, ...dates,
      }),
    }, async ({ kind, saved_report_id, range, since, until }) => {
      let ask = { kind, range, since, until };
      if (saved_report_id) {
        const { data, error } = await ctx.supabase.from("saved_reports").select("name, kind, range, since, until").eq("id", saved_report_id).maybeSingle();
        check(error);
        const saved = found(data, "Saved report");
        ask = { kind: saved.kind, range: saved.range ?? "90d", since: saved.since ?? undefined, until: saved.until ?? undefined };
      }
      const def = reportDef(ask.kind);
      if (!def || !reports.includes(def)) throw new ToolError("Pick a report kind (or a saved_report_id) you have access to.");
      const p = await period(ctx, ask.range as RangeId, ask.since, ask.until);
      const { data, error } = await ctx.supabase.rpc("admin_report", { p_kind: def.kind, p_since: p.since, p_until: p.until });
      check(error);
      return { targetId: saved_report_id ?? null, data: { report: def.title, since: p.since, until: p.until, timezone: p.timezone, columns: def.columns, rows: data ?? [] } };
    });

    defineTool(server, ctx, "analytics_series", {
      ...base, domain: "analytics", title: "Analytics over time",
      description: `Numbers over time from Admin -> Analytics, bucketed by day, week or month to suit the range. Money is in cents. Metrics: ${metrics.map((m) => `${m.id} (${m.title})`).join(", ")}.`,
      inputSchema: z.object({ metrics: z.array(z.enum(metrics.map((m) => m.id) as [string, ...string[]])).min(1).max(10), range: rangeArg, ...dates }),
    }, async ({ metrics: ids, range, since, until }) => {
      const p = await period(ctx, range, since, until);
      const series = await Promise.all(ids.map(async (metric) => {
        const { data, error } = await ctx.supabase.rpc("admin_series", { p_metric: metric, p_bucket: p.by, p_since: p.since, p_until: p.until });
        check(error);
        const points = ((data ?? []) as { bucket: string; value: number }[]).map((x) => ({ bucket: x.bucket, value: Number(x.value) }));
        const m = metrics.find((x) => x.id === metric)!;
        return { metric, title: m.title, unit: m.unit, total: points.reduce((n, x) => n + x.value, 0), points };
      }));
      return { data: { since: p.since, until: p.until, bucket: p.by, timezone: p.timezone, series } };
    });
  }

  if (perms.includes("analytics.view")) {
    defineTool(server, ctx, "analytics_overview", {
      ...base, domain: "analytics", title: "Traffic, channels and funnel",
      description: "Admin -> Analytics for a period: visitors, signups, set up, paying, revenue and spend; channels (search, AI assistants, social, email, texts, ads, referrals, direct) with visits, signups and revenue; campaigns; landing pages; referring sites; conversions; AI assistant visits and crawler visits; the Redial product funnel. Visitors are counted without cookies. Money is in cents.",
      inputSchema: z.object({ range: rangeArg, ...dates }),
    }, async ({ range, since, until }) => {
      const p = await period(ctx, range, since, until);
      const end = new Date(`${p.until}T00:00:00Z`); end.setUTCDate(end.getUTCDate() + 1);
      const { data, error } = await ctx.supabase.rpc("admin_analytics", { p_since: `${p.since}T00:00:00Z`, p_until: end.toISOString() });
      check(error);
      return { data: { since: p.since, until: p.until, timezone: p.timezone, ...(data as Record<string, unknown>) } };
    });

    defineTool(server, ctx, "analytics_search_terms", {
      ...base, domain: "analytics", title: "Google Search terms and pages",
      description: "Google Search Console for a period: clicks, impressions, click rate and average position by search term and by page (top 50 each).",
      inputSchema: z.object({ range: rangeArg, ...dates }),
    }, async ({ range, since, until }) => {
      const p = await period(ctx, range, since, until);
      const { data, error } = await ctx.supabase.from("search_console_rows").select("query, page, clicks, impressions, position").gte("day", p.since).lte("day", p.until).limit(50000);
      check(error);
      const sum = (key: "query" | "page") => {
        const m = new Map<string, { clicks: number; impressions: number; posw: number }>();
        for (const r of data ?? []) { const g = m.get(r[key]) ?? { clicks: 0, impressions: 0, posw: 0 }; g.clicks += r.clicks; g.impressions += r.impressions; g.posw += Number(r.position ?? 0) * r.impressions; m.set(r[key], g); }
        return [...m].map(([k, g]) => ({ [key]: k, clicks: g.clicks, impressions: g.impressions, position: g.impressions ? Math.round((g.posw / g.impressions) * 10) / 10 : null }))
          .sort((x, y) => y.clicks - x.clicks || y.impressions - x.impressions).slice(0, 50);
      };
      return { data: { since: p.since, until: p.until, queries: sum("query"), pages: sum("page") } };
    });

    defineTool(server, ctx, "analytics_ga4", {
      ...base, domain: "analytics", title: "Google Analytics 4 numbers",
      description: "Google Analytics 4 for a period (only visitors who accepted analytics cookies): users, new users, sessions, engagement rate, average session and key events, with the top 25 pages, sources, countries, cities, devices and events. Users are added up by day.",
      inputSchema: z.object({ range: rangeArg, ...dates }),
    }, async ({ range, since, until }) => {
      const p = await period(ctx, range, since, until);
      const [{ data: days, error }, { data: rows, error: e2 }] = await Promise.all([
        ctx.supabase.from("ga4_daily").select("day, active_users, new_users, sessions, engaged_sessions, page_views, session_seconds, key_events, synced_at").gte("day", p.since).lte("day", p.until).order("day"),
        ctx.supabase.from("ga4_rows").select("dimension, value, users, sessions, count").gte("day", p.since).lte("day", p.until).limit(100000),
      ]);
      check(error); check(e2);
      const d = days ?? [];
      const total = (k: "active_users" | "new_users" | "sessions" | "engaged_sessions" | "page_views" | "key_events") => d.reduce((n, r) => n + Number(r[k] ?? 0), 0);
      const sessions = total("sessions");
      const by = (dimension: string) => {
        const m = new Map<string, { value: string; users: number; sessions: number; count: number }>();
        for (const r of rows ?? []) { if (r.dimension !== dimension) continue; const g = m.get(r.value) ?? { value: r.value, users: 0, sessions: 0, count: 0 }; g.users += r.users; g.sessions += r.sessions; g.count += r.count; m.set(r.value, g); }
        return [...m.values()].sort((x, y) => y.count - x.count || y.users - x.users).slice(0, 25);
      };
      return { data: {
        since: p.since, until: p.until, last_synced: d.reduce((t, r) => (r.synced_at > t ? r.synced_at : t), "") || null,
        totals: { users: total("active_users"), new_users: total("new_users"), sessions, engaged_sessions: total("engaged_sessions"), page_views: total("page_views"), key_events: total("key_events"),
          engagement_rate: sessions ? Math.round((total("engaged_sessions") / sessions) * 1000) / 10 : null,
          average_session_seconds: sessions ? Math.round(d.reduce((n, r) => n + Number(r.session_seconds) * r.sessions, 0) / sessions) : null },
        daily: d.map((r) => ({ day: r.day, users: r.active_users, sessions: r.sessions, key_events: r.key_events })),
        counts_note: "pages: count = views; sources: count = key events; events: count = times fired; countries, cities, devices: count = engaged sessions",
        pages: by("page"), sources: by("source"), countries: by("country"), cities: by("city"), devices: by("device"), events: by("event"),
      } };
    });

    defineTool(server, ctx, "analytics_ai_visibility", {
      ...base, domain: "analytics", title: "Do AI assistants recommend Redial?",
      description: "The latest AI visibility check: for each assistant (ChatGPT, Claude, Gemini, Grok, Perplexity) and question, whether Redial was named, its place among the brands named, the competitors named and the links cited.",
      inputSchema: z.object({}),
    }, async () => {
      const { data: run, error } = await ctx.supabase.from("ai_visibility_runs").select("id, created_at, status").order("created_at", { ascending: false }).limit(1).maybeSingle();
      check(error);
      if (!run) return { data: { run: null, note: "No check has run yet." } };
      const { data: checks, error: e2 } = await ctx.supabase.from("ai_visibility_checks").select("model, question, mentioned, rank, competitors, cited_urls, error").eq("run_id", run.id);
      check(e2);
      return { targetId: run.id, data: { run, checks: checks ?? [] } };
    });
  }

  if (perms.includes("comms.view")) {
    defineTool(server, ctx, "waitlist_export", {
      ...base, domain: "waitlist", title: "Export the app waitlist",
      description: "Counts for the Redial app waitlist (by status, platform, product and account type), plus one page of people as CSV (50 per page; pass next_offset for the next). Respect each person's consent and chosen SMS frequency before contacting them.",
      inputSchema: z.object({
        status: z.enum(["waiting", "notified", "invited", "joined", "unsubscribed"]).optional(),
        offset: z.number().int().min(0).max(100000).default(0),
      }),
    }, async ({ status, offset }) => {
      let all = ctx.supabase.from("app_waitlist").select("status, platforms, products, account_type").limit(20000);
      let page = ctx.supabase.from("app_waitlist")
        .select("first_name, last_name, email, phone, platforms, products, account_type, company, team_size, status, consent_email, consent_sms, sms_frequency, update_topics, created_at")
        .order("created_at", { ascending: false }).range(offset, offset + 49);
      if (status) { all = all.eq("status", status); page = page.eq("status", status); }
      const [counts, rows] = await Promise.all([all, page]);
      check(counts.error); check(rows.error);
      const tally = (pick: (r: Record<string, unknown>) => unknown) => {
        const out: Record<string, number> = {};
        for (const r of counts.data ?? []) for (const k of [pick(r)].flat()) if (k) out[String(k)] = (out[String(k)] ?? 0) + 1;
        return out;
      };
      const people = (rows.data ?? []) as Record<string, unknown>[];
      const cols = ["first_name", "last_name", "email", "phone", "platforms", "products", "account_type", "company", "team_size", "status", "consent_email", "consent_sms", "sms_frequency", "update_topics", "created_at"];
      return {
        data: {
          total: counts.data?.length ?? 0,
          by_status: tally((r) => r.status), by_platform: tally((r) => r.platforms), by_product: tally((r) => r.products), by_account_type: tally((r) => r.account_type),
          csv: [cols.join(","), ...people.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n"),
          next_offset: people.length === 50 ? offset + 50 : null,
        },
      };
    });
  }
}
