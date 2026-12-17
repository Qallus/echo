import Link from "next/link";
import { notFound } from "next/navigation";
import { Monitor } from "lucide-react";
import { AutomationStudio } from "@/components/automations/studio";
import { Button } from "@/components/ui/button";
import { automationForEditing, automationsAccess, builderChoices } from "@/lib/automations/data";
import { builderContext } from "@/lib/flows/data";

export const metadata = { title: "Automations · Redial" };

// The builder for one automation. The canvas needs a larger screen; phones
// get a pointer back to the list.
export default async function AutomationStudioPage({ params }: { params: Promise<{ id: string }> }) {
  await automationsAccess();
  const { id } = await params;
  const automation = /^[0-9a-f-]{36}$/i.test(id) ? await automationForEditing(id) : null;
  if (!automation || !automation.workspace.id) notFound();
  // Phone call blocks pick recordings, lines, Directory contacts and extensions like Call Tree's.
  const [choices, callContext] = await Promise.all([
    builderChoices(automation.workspace.id, automation.id),
    builderContext(automation.callFlowId ?? "00000000-0000-0000-0000-000000000000"),
  ]);
  return (
    <>
      <div className="hidden md:block"><AutomationStudio initial={automation} choices={choices} callContext={callContext} /></div>
      <div className="mx-auto max-w-md space-y-3 px-4 py-16 text-center md:hidden">
        <Monitor className="mx-auto size-8 text-muted-foreground" />
        <p className="font-semibold">Open the builder on a computer</p>
        <p className="text-sm text-muted-foreground">Building &ldquo;{automation.name}&rdquo; needs a bigger screen. You can still see your automations on your phone.</p>
        <Button variant="outline" nativeButton={false} render={<Link href="/automations" />}>Back to Automations</Button>
      </div>
    </>
  );
}
