// A recording as one Markdown file (summary, action items, dates, highlights,
// transcript), for dropping into a notes folder or a code project. Client-safe.
import { formatClock, formatDuration } from "@/lib/format";
import { namedLines } from "@/lib/speakers";
import type { RecordingDetail } from "@/lib/types";

export type MarkdownParts = { summary: boolean; actions: boolean; highlights: boolean; transcript: boolean };
export const ALL_PARTS: MarkdownParts = { summary: true, actions: true, highlights: true, transcript: true };

// Keeps a value safe inside a double-quoted YAML string.
const yaml = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
// One line, so a stray newline can't break a list item or heading.
const flat = (v: string) => v.replace(/\s*\n+\s*/g, " ").trim();

export function recordingMarkdown(d: RecordingDetail, parts: MarkdownParts = ALL_PARTS, workspace?: string): string {
  const { recording: r, summary, highlights, segments } = d;
  const date = new Date(r.createdAt);
  const out: string[] = [
    "---",
    `title: ${yaml(r.title)}`,
    `date: ${date.toISOString()}`,
    `duration: ${yaml(formatDuration(r.durationSec))}`,
    ...(workspace ? [`workspace: ${yaml(workspace)}`] : []),
    `source: ${yaml("Redial recording")}`,
    `recording_id: ${r.id}`,
    "---",
    "",
    `# ${flat(r.title)}`,
    "",
    `${date.toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" })} · ${formatDuration(r.durationSec)}`,
    "",
  ];

  if (parts.summary && summary) {
    out.push("## Summary", "", summary.overview.trim(), "");
    const sections = summary.sections?.filter((s) => s.bullets.length) ?? [];
    if (sections.length) {
      for (const s of sections) out.push(`### ${flat(s.heading)}`, "", ...s.bullets.map((b) => `- ${flat(b)}`), "");
    } else if (summary.keyPoints.length) {
      out.push("### Key points", "", ...summary.keyPoints.map((k) => `- ${flat(k)}`), "");
    }
    if (summary.dates?.length) {
      out.push("### Dates mentioned", "");
      for (const m of summary.dates) {
        const when = [m.date, m.start && !m.allDay ? m.start : null].filter(Boolean).join(" ");
        out.push(`- **${when}**: ${flat(m.title)}${m.location ? ` (${flat(m.location)})` : ""}${m.people.length ? `, with ${m.people.join(", ")}` : ""}`);
      }
      out.push("");
    }
  }

  if (parts.actions && summary?.actionGroups.some((g) => g.items.length)) {
    out.push("## Action items", "");
    for (const g of summary.actionGroups.filter((x) => x.items.length)) {
      out.push(`### ${flat(g.owner)}${g.role ? ` (${flat(g.role)})` : ""}`, "", ...g.items.map((i) => `- [${i.done ? "x" : " "}] ${flat(i.text)}`), "");
    }
  }

  if (parts.highlights && highlights.length) {
    out.push("## Highlights", "");
    for (const h of highlights) {
      const label = h.kind === "flag" ? " (flagged)" : h.kind === "note" ? " (note)" : "";
      out.push(`- **${formatClock(h.startSec)}**${label} ${flat(h.title || h.text)}`);
      for (const b of h.bullets ?? []) out.push(`  - ${flat(b)}`);
    }
    out.push("");
  }

  if (parts.transcript && segments.length) {
    out.push("## Transcript", "");
    for (const line of namedLines(d, formatClock)) out.push(line.replace(/^\[([^\]]+)\] ([^:]+):/, "**[$1] $2:**"), "");
  }

  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

// "SIG booking tool and scheduling workflow.md": safe on Windows, Mac and Linux.
export function markdownFilename(title: string, date: string) {
  const day = date.slice(0, 10);
  const base = title.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "recording";
  return `${day} ${base}.md`;
}
