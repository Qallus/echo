import { StudioView } from "@/components/studio/studio-view";
import { requireUser } from "@/lib/data";
import { myStudioAudio } from "@/lib/studio/data";

// Greetings (the library) or Recording Studio (Create, Sound System).
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ tab?: string; script?: string }> }) {
  const { tab, script } = await searchParams;
  return { title: `${script || tab === "studio" || tab === "sound" ? "Recording Studio" : "Greetings"} · Redial` };
}

// Recording Studio: greetings, extension prompts, phone menus and hold
// messages, recorded, uploaded or made with an AI voice, with music.
// ?tab=library | studio | sound (Sound System: beats, sound effects, Mixer).
export default async function StudioPage({ searchParams }: { searchParams: Promise<{ tab?: string; script?: string; kind?: string; name?: string; extension?: string }> }) {
  await requireUser();
  const [sp, items] = await Promise.all([searchParams, myStudioAudio()]);
  const { tab } = sp;
  const cut = (v: string | undefined, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);
  const prefill = sp.script ? { script: cut(sp.script, 2000), kind: cut(sp.kind, 20), name: cut(sp.name, 120), extension: cut(sp.extension, 40) } : undefined;
  return (
    <div className="w-full space-y-6 px-4 pt-4 pb-8 sm:px-6 lg:px-8 2xl:px-10">
      <StudioView items={items} initialTab={prefill || tab === "studio" ? "studio" : tab === "sound" ? "sound" : "library"} prefill={prefill} />
    </div>
  );
}
