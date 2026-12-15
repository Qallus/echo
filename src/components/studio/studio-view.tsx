"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { MediaStudio } from "@/components/studio/media-studio";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import { SoundSystem, type SoundPanel } from "@/components/studio/sound-system";
import { Button } from "@/components/ui/button";
import { StudioLibrary } from "@/components/studio/studio-library";
import { QuickGreeting, type GreetingPrefill } from "@/components/studio/quick-greeting";
import type { StudioAudio } from "@/lib/studio/types";
import { cn } from "@/lib/utils";
import { PageTitle } from "@/components/shell/page-title";

export type StudioTab = "library" | "studio" | "sound" | "agents";
const TABS: StudioTab[] = ["library", "studio", "sound", "agents"];
const TAB_LABEL: Record<StudioTab, string> = { library: "Library", studio: "Create Greetings", sound: "Drum Machine", agents: "AI Voice Agents" };
const TAB_INTRO: Record<StudioTab, string> = {
  library: "Your greetings, extension prompts, phone menus and hold messages. Play or download them, see which call tree uses each one, and archive the ones you don't need.",
  studio: "Make a greeting, phone menu, extension or hold message with an AI voice in four steps, or record your own and add music.",
  sound: "Make beats in layers with drum kits, synths, recorded instruments and background sounds, then blend them with a greeting in the Mixer.",
  agents: "The AI that answers and works your phone line, using the greetings and voices you make here.",
};

// Sound Studio: the library, Create Greetings (greetings and the full studio),
// Drum Machine (beats, sound effects and the Mixer) and AI Voice Agents (the
// same overview as Agents → AI Agents, passed in from the server).
export function StudioView({ items, initialTab, prefill, agents }: { items: StudioAudio[]; initialTab: StudioTab; prefill?: GreetingPrefill; agents: ReactNode }) {
  const router = useRouter();
  const [tab, setTab] = useState<StudioTab>(initialTab);
  const [soundOpened, setSoundOpened] = useState(initialTab === "sound");
  const [panel, setPanel] = useState<SoundPanel>(null);
  const open = (t: StudioTab) => {
    setTab(t);
    if (t === "sound") setSoundOpened(true);
    // Keep the address in step so a reload or shared link opens the same tab.
    window.history.replaceState(null, "", `?tab=${t}`);
  };
  const refresh = () => router.refresh();
  return (
    <div className="space-y-6">
      <PageTitle title="Sound Studio">
        <p>{TAB_INTRO[tab]}</p>
      </PageTitle>
      <div className="flex flex-wrap items-center gap-3">
      <div className="grid w-full grid-cols-2 gap-1 rounded-lg border bg-muted/40 p-1 sm:flex sm:w-fit" role="tablist" aria-label="Sound Studio">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => open(t)}
            className={cn("flex-1 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap sm:flex-none sm:px-4", tab === t ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {t === "library" && items.length ? `Library (${items.filter((a) => !a.archived_at).length})` : TAB_LABEL[t]}
          </button>
        ))}
      </div>
      {/* Drum Machine tools, at the far right of the tabs. */}
      {tab === "sound" && (
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={() => setPanel("ai")}><Sparkles /> AI Beats</Button>
          <Button variant="outline" onClick={() => setPanel("mixer")}><SlidersHorizontal /> Mixer</Button>
        </div>
      )}
      </div>
      {/* The studio stays mounted so a voiceover or beat in progress isn't lost when checking the library. */}
      <div hidden={tab !== "library"}><StudioLibrary items={items} onChanged={refresh} /></div>
      <div hidden={tab !== "studio"} className="space-y-6">
        <QuickGreeting prefill={prefill} onSaved={refresh} />
        <details className="group rounded-2xl border bg-card">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 sm:p-6">
            <span>
              <span className="block text-lg font-semibold">Record your own voice, upload, or add music</span>
              <span className="block text-sm text-muted-foreground">The full studio: microphone or file, AI voice with speed, a music bed, levels and mixing.</span>
            </span>
            <span className="shrink-0 text-sm text-muted-foreground group-open:hidden">Open</span>
            <span className="hidden shrink-0 text-sm text-muted-foreground group-open:inline">Close</span>
          </summary>
          <div className="border-t p-4 sm:p-6"><MediaStudio library={items} onSaved={refresh} onOpenSoundSystem={() => open("sound")} /></div>
        </details>
      </div>
      {/* Mounted only once opened, then kept, so a beat or mix in progress survives switching tabs. */}
      {soundOpened && <div hidden={tab !== "sound"}><SoundSystem library={items} onSaved={refresh} panel={panel} onPanel={setPanel} /></div>}
      <div hidden={tab !== "agents"}>{agents}</div>
    </div>
  );
}
