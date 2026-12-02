"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { LocalDate } from "@/components/local-date";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Switch } from "@/components/ui/switch";
import { createWebhook, removeWebhook, setWebhookActive } from "@/lib/api/webhook-actions";
import { WEBHOOK_EVENTS } from "@/lib/api/webhook-events";

export type WebhookRow = { id: string; workspace_id: string; url: string; events: string[]; active: boolean };
export type DeliveryRow = { id: string; endpoint_id: string; event: string; status: "pending" | "sent" | "failed"; attempts: number; response_status: number | null; error: string | null; created_at: string };

// Developer -> Webhooks: addresses Redial posts events to, and the delivery log.
export function Webhooks({ hooks, deliveries, workspaces }: { hooks: WebhookRow[]; deliveries: DeliveryRow[]; workspaces: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [workspaceId, setWorkspaceId] = useState(workspaces[0]?.id ?? "");
  const [events, setEvents] = useState<string[]>(WEBHOOK_EVENTS.map((e) => e.id));
  const [secret, setSecret] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const wsName = (id: string) => workspaces.find((w) => w.id === id)?.name ?? "Workspace";
  const create = () => start(async () => {
    const r = await createWebhook({ workspaceId, url, events });
    setMsg(r);
    if (r.secret) { setSecret(r.secret); setUrl(""); }
  });
  const close = () => { setOpen(false); setSecret(null); setMsg({}); };

  return (
    <div className="space-y-4">
      {workspaces.length === 0 ? <p className="text-sm text-muted-foreground">Only owners and admins of a workspace can add webhooks.</p>
        : <Button size="sm" onClick={() => setOpen(true)}><Plus /> New webhook</Button>}
      {hooks.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {hooks.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{h.url}</div>
                <div className="text-xs text-muted-foreground">{wsName(h.workspace_id)} · {h.events.join(", ")}</div>
              </div>
              <Switch checked={h.active} disabled={pending} aria-label={`Send to ${h.url}`} onCheckedChange={(v) => start(async () => setMsg(await setWebhookActive(h.id, v)))} />
              <Button size="sm" variant="outline" disabled={pending} onClick={() => { if (confirm("Remove this webhook?")) start(async () => setMsg(await removeWebhook(h.id))); }}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      {!open && (msg.ok || msg.error) && <p role="status" className={msg.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.error ?? msg.ok}</p>}
      {deliveries.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Recent deliveries</summary>
          <ul className="mt-2 divide-y rounded-lg border text-sm">
            {deliveries.map((d) => (
              <li key={d.id} className="flex flex-wrap gap-x-3 px-3 py-2">
                <code className="text-xs">{d.event}</code>
                <span className={d.status === "failed" ? "text-destructive" : "text-muted-foreground"}>
                  {d.status === "sent" ? `Sent (${d.response_status})` : d.status === "failed" ? "Gave up" : d.attempts ? `Trying again (${d.attempts} so far)` : "Waiting"}{d.error ? `: ${d.error}` : ""}
                </span>
                <span className="ml-auto text-xs text-muted-foreground"><LocalDate iso={d.created_at} /></span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <ResponsivePanel id="webhook" open={open} onOpenChange={(o) => !o && close()} defaultWidth={480} title="New webhook"
        description="Redial posts to your address the moment something happens."
        footer={secret ? <Button onClick={close}>Done</Button> : <Button disabled={pending || !url.trim() || !events.length} onClick={create}>{pending ? "Adding…" : "Add webhook"}</Button>}>
        {secret ? (
          <div className="space-y-3 p-4">
            <p className="text-sm font-medium">Copy the signing secret now. It won&apos;t be shown again.</p>
            <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-2"><code className="flex-1 break-all text-xs">{secret}</code><CopyButton value={secret} /></div>
            <p className="text-xs text-muted-foreground">Your app uses it to check that a message really came from Redial.</p>
          </div>
        ) : (
          <div className="space-y-4 p-4">
            <div className="space-y-1.5">
              <Label htmlFor="hook-url">Address</Label>
              <Input id="hook-url" type="url" value={url} placeholder="https://example.com/redial" onChange={(e) => setUrl(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hook-ws">Workspace</Label>
              <Pick id="hook-ws" label="Workspace" value={workspaceId} onChange={setWorkspaceId} options={workspaces.map((w) => ({ value: w.id, label: w.name }))} />
            </div>
            {WEBHOOK_EVENTS.map((e) => (
              <label key={e.id} className="flex items-start justify-between gap-3 text-sm">
                <span><span className="block font-medium">{e.label}</span><span className="block text-xs text-muted-foreground">{e.detail} <code>{e.id}</code></span></span>
                <Switch checked={events.includes(e.id)} aria-label={e.label} onCheckedChange={(v) => setEvents((x) => (v ? [...x, e.id] : x.filter((i) => i !== e.id)))} />
              </label>
            ))}
            {msg.error && <p role="status" className="text-sm text-destructive">{msg.error}</p>}
          </div>
        )}
      </ResponsivePanel>
    </div>
  );
}
