"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Briefcase, Loader2, Lock, Radar } from "lucide-react";
import { cn } from "@/lib/utils";
import { pickCrmWorkspace } from "./actions";

// Which workspace's contacts, pipeline, plans, docs and cards to show.
// Remembered in a cookie so every CRM page (and its actions) agree.
// Staff also get Lead Gen (finding businesses by the software they use) as
// the last tab; picking a workspace from there goes back to Leads.
export function WorkspaceSwitch({ current, workspaces, leadGen }: {
  current: string; workspaces: { id: string; name: string; personal: boolean }[]; leadGen?: { on: boolean };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const pick = (id: string) => {
    start(async () => { await pickCrmWorkspace(id); if (leadGen?.on) router.push("/leads"); else router.refresh(); });
  };
  return (
    <div role="radiogroup" aria-label="Workspace" className="slide-row flex items-center gap-1 rounded-xl border bg-muted/40 p-1 text-sm max-md:w-full md:w-fit">
      {workspaces.map((w) => {
        const on = w.id === current && !leadGen?.on;
        const Icon = w.personal ? Lock : Briefcase;
        return (
          <button key={w.id} type="button" role="radio" aria-checked={on} onClick={() => (!on || leadGen?.on) && pick(w.id)}
            className={cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors", on ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            <Icon className="size-3.5" /> {w.name}
          </button>
        );
      })}
      {leadGen && (
        <Link href="/leads/lead-gen" role="radio" aria-checked={leadGen.on}
          className={cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors", leadGen.on ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          <Radar className="size-3.5" /> Lead Gen
        </Link>
      )}
      {pending && <Loader2 className="ml-1 size-4 animate-spin text-muted-foreground" />}
    </div>
  );
}
