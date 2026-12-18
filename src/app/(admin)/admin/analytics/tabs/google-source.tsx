import { GoogleConnectButton, SyncButton } from "./controls";

type Source = {
  connection: { account_email: string | null; status: "active" | "error"; last_error: string | null } | null;
  serviceEmail: string | null;
};

// Where the Google Analytics and Search tabs get their numbers: the signed-in
// staff member's Connect with Google, else Redial's service account. Shows
// Connect / Reconnect / Disconnect and Sync now to staff who manage settings.
export function GoogleSourceBar({ tab, source, what, note, canSync }: { tab: "google" | "search"; source: Source; what: React.ReactNode; note: React.ReactNode; canSync: boolean }) {
  const c = source.connection;
  const live = c?.status === "active";
  const ready = live || Boolean(source.serviceEmail);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/30 p-3 text-sm">
      <span className="min-w-0 flex-1 text-muted-foreground">
        {live ? <>{what}, read as <span className="font-medium text-foreground">{c.account_email ?? "your Google account"}</span> (Connect with Google). </>
          : c ? <span className="text-destructive">{c.last_error ?? "Google access stopped working."} </span>
          : source.serviceEmail ? <>{what}, read by <span className="font-medium text-foreground">{source.serviceEmail}</span>. </>
          : <>Not connected yet. Click Connect with Google and sign in with the Google account that can see {what}. </>}
        {ready && note}
      </span>
      {canSync && (
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <GoogleConnectButton tab={tab} connected={c?.status ?? null} />
          {ready && <SyncButton source={tab === "google" ? "ga4" : "search"} />}
        </span>
      )}
    </div>
  );
}
