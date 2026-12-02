"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { KeyRound, Plus } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { LocalDate } from "@/components/local-date";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Switch } from "@/components/ui/switch";
import { createApiKey, revokeApiKey } from "@/lib/api/key-actions";

export type ApiKeyRow = {
  id: string; workspace_id: string; name: string; hint: string; access: "read" | "write"; include_calls: boolean;
  created_at: string; last_used_at: string | null; revoked_at: string | null;
};

// Developer -> API keys: keys for the REST API (/api/v1), one workspace each.
// Owners and admins of a workspace make and revoke them; the key is shown once.
export function ApiKeys({ keys, workspaces, apiBase }: { keys: ApiKeyRow[]; workspaces: { id: string; name: string }[]; apiBase: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [workspaceId, setWorkspaceId] = useState(workspaces[0]?.id ?? "");
  const [access, setAccess] = useState<"read" | "write">("read");
  const [includeCalls, setIncludeCalls] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const wsName = (id: string) => workspaces.find((w) => w.id === id)?.name ?? "Workspace";
  const active = keys.filter((k) => !k.revoked_at);

  const create = () => start(async () => {
    const r = await createApiKey({ workspaceId, name, access, includeCalls });
    setMsg(r);
    if (r.key) { setMade(r.key); setName(""); }
  });
  const close = () => { setOpen(false); setMade(null); setMsg({}); };

  return (
    <div className="space-y-4">
      {workspaces.length === 0 ? (
        <p className="text-sm text-muted-foreground">Only owners and admins of a workspace can make API keys.</p>
      ) : (
        <Button size="sm" onClick={() => setOpen(true)}><Plus /> New API key</Button>
      )}
      {active.length ? (
        <ul className="divide-y rounded-lg border">
          {active.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
              <KeyRound className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{k.name} <code className="ml-1 text-xs text-muted-foreground">{k.hint}</code></div>
                <div className="text-xs text-muted-foreground">
                  {wsName(k.workspace_id)} · {k.access === "write" ? "Read and write" : "Read only"}{k.include_calls ? " · includes calls" : ""} · made <LocalDate iso={k.created_at} short />
                  {" · "}{k.last_used_at ? <>last used <LocalDate iso={k.last_used_at} short /></> : "never used"}
                </div>
              </div>
              <Button size="sm" variant="outline" disabled={pending}
                onClick={() => { if (confirm(`Revoke "${k.name}"? Apps using it stop working right away.`)) start(async () => setMsg(await revokeApiKey(k.id))); }}>Revoke</Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No API keys yet.</p>
      )}
      {!open && (msg.ok || msg.error) && <p role="status" className={msg.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.error ?? msg.ok}</p>}
      <p className="text-xs text-muted-foreground">Send the key as <code>Authorization: Bearer rdl_…</code> to <code>{apiBase}</code>. <Link href="/developers#api" className="underline">API reference</Link></p>

      <ResponsivePanel id="api-key" open={open} onOpenChange={(o) => !o && close()} defaultWidth={480} title="New API key"
        description="A key reads one workspace's recordings, transcripts, summaries and action items."
        footer={made ? <Button onClick={close}>Done</Button> : <Button disabled={pending || !name.trim() || !workspaceId} onClick={create}>{pending ? "Creating…" : "Create key"}</Button>}>
        {made ? (
          <div className="space-y-3 p-4">
            <p className="text-sm font-medium">Copy your key now. For your security it won&apos;t be shown again.</p>
            <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-2">
              <code className="flex-1 break-all text-xs">{made}</code>
              <CopyButton value={made} />
            </div>
            <p className="text-xs text-muted-foreground">Keep it secret, like a password. If it leaks, revoke it and make a new one.</p>
          </div>
        ) : (
          <div className="space-y-4 p-4">
            <div className="space-y-1.5">
              <Label htmlFor="key-name">Name</Label>
              <Input id="key-name" value={name} maxLength={80} placeholder="Our CRM" onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="key-ws">Workspace</Label>
              <Pick id="key-ws" label="Workspace" value={workspaceId} onChange={setWorkspaceId} options={workspaces.map((w) => ({ value: w.id, label: w.name }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="key-access">Access</Label>
              <Pick id="key-access" label="Access" value={access} onChange={(v) => setAccess(v === "write" ? "write" : "read")}
                options={[{ value: "read", label: "Read only" }, { value: "write", label: "Read and write (mark action items done)" }]} />
            </div>
            <label className="flex items-start justify-between gap-3 text-sm">
              <span><span className="block font-medium">Include my calls</span><span className="block text-xs text-muted-foreground">Calls on Redial lines you own: caller, status, summary and message.</span></span>
              <Switch checked={includeCalls} onCheckedChange={setIncludeCalls} aria-label="Include my calls" />
            </label>
            {msg.error && <p role="status" className="text-sm text-destructive">{msg.error}</p>}
          </div>
        )}
      </ResponsivePanel>
    </div>
  );
}
