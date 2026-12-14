import { StudioView, type StudioTab } from "@/components/studio/studio-view";
import { AiAgentsOverview } from "@/components/redial/ai-agents-overview";
import { requireUser } from "@/lib/data";
import { callsBadge } from "@/lib/redial/data";
import { myStudioAudio } from "@/lib/studio/data";

export const metadata = { title: "Sound Studio · Redial" };

// Sound Studio: greetings, extension prompts, phone menus and hold messages,
// recorded, uploaded or made with an AI voice; beats in the Drum Machine; and
// the AI voice agents that use them.
// ?tab=library | studio (Create Greetings) | sound (Drum Machine) | agents (AI Voice Agents).
const TABS: StudioTab[] = ["library", "studio", "sound", "agents"];

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ tab?: string; script?: string; kind?: string; name?: string; extension?: string }> }) {
  await requireUser();
  const [sp, items, badge] = await Promise.all([searchParams, myStudioAudio(), callsBadge()]);
  const cut = (v: string | undefined, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);
  const prefill = sp.script ? { script: cut(sp.script, 2000), kind: cut(sp.kind, 20), name: cut(sp.name, 120), extension: cut(sp.extension, 40) } : undefined;
  const tab = prefill ? "studio" : TABS.find((t) => t === sp.tab) ?? "library";
  return (
    <div className="w-full space-y-6 px-4 pt-4 pb-8 sm:px-6 lg:px-8 2xl:px-10">
      <StudioView items={items} initialTab={tab} prefill={prefill} agents={<AiAgentsOverview line={badge !== null} />} />
    </div>
  );
}
