"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MediaStudio } from "@/components/studio/media-studio";
import { SoundSystem } from "@/components/studio/sound-system";
import { StudioLibrary } from "@/components/studio/studio-library";
import { QuickGreeting, type GreetingPrefill } from "@/components/studio/quick-greeting";
import type { StudioAudio } from "@/lib/studio/types";
import { cn } from "@/lib/utils";
import { PageTitle } from "@/components/shell/page-title";

export type StudioTab = "library" | "studio" | "sound";
const TAB_LABEL: Record<StudioTab, string> = { library: "Library", studio: "Create", sound: "Sound System" };

// Recording Studio: the library, Create (greetings and the classic studio)
// and Sound System (beats, sound effects and the Mixer).
export function StudioView({ items, initialTab, prefill }: { items: StudioAudio[]; initialTab: StudioTab; prefill?: GreetingPrefill }) {
  const router = useRouter();
  const [tab, setTab] = useState<StudioTab>(initialTab);
  const [soundOpened, setSoundOpened] = useState(initialTab === "sound");
  const open = (t: StudioTab) => { setTab(t); if (t === "sound") setSoundOpened(true); };
  const refresh = () => router.refresh();
  // The sidebar's Greetings opens the library, Recording Studio opens Create:
  // the title follows the tab.
  return (
    <div className="space-y-6">
      {tab === "library" ? (
        <PageTitle title="Greetings">
          <p>Your greetings, extension prompts, phone menus and hold messages. Play or download them, see which call tree uses each one, and archive the ones you don&apos;t need.</p>
        </PageTitle>
      ) : (
        <PageTitle title="Recording Studio">
          <p>Greetings, phone menus, extension and hold messages for your phone line. Make one with an AI voice in four steps, record your own, or make beats and blend in music and sound effects in Sound System.</p>
        </PageTitle>
      )}
      <div className="flex w-full gap-1 rounded-lg border bg-muted/40 p-1 sm:w-fit" role="tablist" aria-label="Studio">
        {(["library", "studio", "sound"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => open(t)}
            className={cn("flex-1 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap sm:flex-none sm:px-4", tab === t ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {t === "library" && items.length ? `Library (${items.filter((a) => !a.archived_at).length})` : TAB_LABEL[t]}
          </button>
        ))}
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
      {soundOpened && <div hidden={tab !== "sound"}><SoundSystem library={items} onSaved={refresh} /></div>}
    </div>
  );
}
