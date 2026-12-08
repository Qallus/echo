import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listWorkspaces, requireUser } from "@/lib/data";
import { googleKeys } from "@/lib/google/oauth";
import { microsoftKeys } from "@/lib/microsoft/oauth";
import { createClient } from "@/lib/supabase/server";
import { CalendarCard, type CalendarState } from "./calendar-card";

export const metadata = { title: "Connected accounts · Settings · Redial" };

const ERRORS: Record<string, string> = {
  google_denied: "Google wasn't connected because the permission screen was closed or declined.",
  google_state: "That sign-in link expired. Click Connect Google again.",
  google_failed: "Google couldn't be connected. Try again in a minute.",
  google_not_configured: "Google isn't available yet.",
  microsoft_denied: "Outlook wasn't connected because the Microsoft sign-in was closed or declined.",
  microsoft_state: "That sign-in link expired. Click Connect Outlook again.",
  microsoft_failed: "Outlook couldn't be connected. Try again in a minute.",
  microsoft_not_configured: "Outlook isn't available yet.",
};

type Row = { id: string; provider: string; account_email: string | null; workspace_id: string | null; status: "active" | "error"; last_error: string | null; last_synced_at: string | null };
const stateOf = (r: Row | undefined): CalendarState => r
  ? { connected: true, email: r.account_email, workspaceId: r.workspace_id, status: r.status, lastError: r.last_error, lastSyncedAt: r.last_synced_at }
  : { connected: false };

// Accounts people link to Redial: Google and Outlook calendars; Apple next.
export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ connected, error }, gKeys, mKeys, workspaces, { data }] = await Promise.all([
    searchParams, googleKeys(), microsoftKeys(), listWorkspaces(),
    supabase.from("account_connections").select("id, provider, account_email, workspace_id, status, last_error, last_synced_at").eq("user_id", user.id),
  ]);
  const rows = (data ?? []) as Row[];
  const google = stateOf(rows.find((r) => r.provider === "google"));
  const outlook = stateOf(rows.find((r) => r.provider === "microsoft"));
  const options = workspaces.map((w) => ({ value: w.id, label: w.isPersonal ? `${w.name} (personal)` : w.name }));
  const both = google.connected && outlook.connected;
  const msId = rows.find((r) => r.provider === "microsoft")?.id;
  const { count: msLinked } = msId
    ? await supabase.from("calendar_sync_links").select("event_id", { count: "exact", head: true }).eq("connection_id", msId)
    : { count: 0 };

  return (
    <div className="max-w-3xl space-y-6">
      {connected === "google" && <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">Google is connected and your calendar has synced.</p>}
      {connected === "microsoft" && <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">Outlook is connected and your calendar has synced.</p>}
      {error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{ERRORS[error] ?? "Something went wrong."}</p>}

      <CalendarCard provider="google" state={google} available={Boolean(gKeys)} workspaces={options} otherConnected={both} />
      <CalendarCard provider="microsoft" state={outlook} available={Boolean(mKeys)} workspaces={options} otherConnected={both} linked={msLinked ?? 0} />

      <Card>
        <CardHeader>
          <CardTitle>Apple</CardTitle>
          <CardDescription>iCloud calendar on iPhone is coming soon.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Redial only uses a connected account for the features you turn on. See <a href="/privacy#google-user-data" className="underline">how we handle connected account data</a>.
        </CardContent>
      </Card>
    </div>
  );
}
