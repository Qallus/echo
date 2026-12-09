import type { LucideIcon } from "lucide-react";

// A Design tab that's still being built: what it will do.
export function ComingNext({ icon: Icon, title, points }: { icon: LucideIcon; title: string; points: string[] }) {
  return (
    <div className="mx-auto max-w-xl space-y-3 rounded-xl border border-dashed p-6 text-center">
      <Icon className="mx-auto size-8 text-muted-foreground" />
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="space-y-1 text-sm text-muted-foreground">{points.map((p) => <li key={p}>{p}</li>)}</ul>
      <p className="text-xs text-muted-foreground">Coming in the next Design steps.</p>
    </div>
  );
}
