"use client";

import { useState } from "react";
import { Download, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { formatClock } from "@/lib/format";
import { useRecorder } from "./recorder-provider";
import { choiceDetails, SaveFields, type SaveChoice } from "./save-fields";

export type SaveDetails = { workspaceId: string; title: string; summaryTemplate: string | null; links: string[] };

const kindLabel = (s: { source: string; idea?: boolean }) => (s.idea ? "Idea" : s.source === "phone_call" ? "Call" : "Meeting");
const defaultTitle = (s: { source: string; startedAt: string; idea?: boolean }) => {
  const d = new Date(s.startedAt);
  return `${kindLabel(s)} ${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
};

// Shown when a recording stops. The audio is only in this browser until Save,
// so the sheet can't be swiped or clicked away; Discard asks first.
export function SaveSheet({ open }: { open: boolean }) {
  const r = useRecorder();
  const s = r.session!;
  const [choice, setChoice] = useState<SaveChoice>(() => ({ workspaceId: null, title: defaultTitle(s), type: s.idea ? "feature-request" : "adaptive", links: [] }));
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const saving = r.status === "saving";
  const ws = r.workspaces.find((w) => w.id === choice.workspaceId);

  const save = () => {
    if (!ws) return;
    r.save({ workspaceId: ws.id, title: choice.title.trim() || defaultTitle(s), ...choiceDetails(choice, ws.isPersonal) });
  };

  return (
    <ResponsivePanel open={open} onOpenChange={(o) => { if (!o && !saving) setConfirmDiscard(true); }} id="save-recording" defaultWidth={480} fullHeight
      title="Save recording" description={`${kindLabel(s)} · ${formatClock(r.elapsed)}`}
      footer={confirmDiscard ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">Delete this recording? It hasn&apos;t been saved, so it can&apos;t be brought back.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" variant="outline" onClick={() => setConfirmDiscard(false)}>Keep it</Button>
            <Button size="lg" variant="destructive" onClick={r.discard}><Trash2 /> Delete</Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <Button size="lg" variant="ghost" disabled={saving} onClick={() => setConfirmDiscard(true)}>Discard</Button>
          <Button size="lg" disabled={!ws || saving} onClick={save}>
            {saving ? <><Loader2 className="animate-spin" /> Saving…</> : ws ? "Save" : "Choose Business or Personal"}
          </Button>
        </div>
      )}>
      <div className="space-y-5 pb-2">
        {r.status === "failed" && (
          <div role="alert" className="space-y-2 rounded-xl border border-destructive/40 p-3 text-sm">
            <p className="text-destructive">{r.error}</p>
            <p className="text-muted-foreground">Your audio is still here. Try Save again, or download it so nothing is lost.</p>
            <Button size="sm" variant="outline" onClick={r.downloadAudio}><Download /> Download audio</Button>
          </div>
        )}
        <fieldset disabled={saving} className="contents">
          <SaveFields workspaces={r.workspaces} value={choice} onChange={setChoice} />
        </fieldset>
      </div>
    </ResponsivePanel>
  );
}
