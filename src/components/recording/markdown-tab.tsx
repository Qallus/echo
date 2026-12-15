"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ALL_PARTS, markdownFilename, recordingMarkdown, type MarkdownParts } from "@/lib/recording-markdown";
import type { RecordingDetail } from "@/lib/types";

const PARTS: { key: keyof MarkdownParts; label: string }[] = [
  { key: "summary", label: "Summary" },
  { key: "actions", label: "Action items" },
  { key: "highlights", label: "Highlights" },
  { key: "transcript", label: "Transcript" },
];

// Markdown tab: the recording as a .md file to copy or download (for a notes
// folder or a VS Code project). Built in the browser from what the page has.
export function MarkdownTab({ detail, workspace }: { detail: RecordingDetail; workspace: string }) {
  const [parts, setParts] = useState<MarkdownParts>(ALL_PARTS);
  const [copied, setCopied] = useState(false);
  const md = useMemo(() => recordingMarkdown(detail, parts, workspace), [detail, parts, workspace]);
  const filename = markdownFilename(detail.recording.title, detail.recording.createdAt);

  const download = () => {
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: filename }).click();
    URL.revokeObjectURL(url);
  };
  const copy = async () => {
    await navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {PARTS.map((p) => (
            <label key={p.key} className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={parts[p.key]} onCheckedChange={(v) => setParts((s) => ({ ...s, [p.key]: !!v }))} />
              {p.label}
            </label>
          ))}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={copy}>{copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}</Button>
          <Button size="sm" onClick={download}><Download /> Download .md</Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Saves as <span className="font-medium text-foreground">{filename}</span></p>
      <pre className="max-h-[60vh] overflow-auto rounded-xl border bg-muted/40 p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">{md}</pre>
    </div>
  );
}
