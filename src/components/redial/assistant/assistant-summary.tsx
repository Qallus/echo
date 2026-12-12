import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { defaultGreeting } from "@/lib/redial/assistant";
import { VOICES, type Line } from "@/lib/redial/types";

// The Dialpad's Assistant tab: a quick look, with a link to the assistant's
// own page where it's set up.
export function AssistantSummary({ line, ownerFirst }: { line: Line; ownerFirst: string }) {
  const voice = VOICES.find((v) => v.id === line.voice);
  return (
    <div className="max-w-3xl space-y-4 rounded-2xl border bg-card p-5">
      <div>
        <h2 className="text-base font-semibold">{line.assistant_name}, your AI Call Assistant</h2>
        <p className="text-sm text-muted-foreground">{voice ? `${voice.label} voice · ${voice.detail}` : line.voice}</p>
      </div>
      <div className="rounded-2xl rounded-tl-sm bg-muted px-4 py-3">{line.greeting?.trim() || defaultGreeting(line, ownerFirst)}</div>
      <Button nativeButton={false} render={<Link href={`/agents/ai/assistant?line=${line.id}`} />}>Edit your assistant <ArrowRight /></Button>
    </div>
  );
}
