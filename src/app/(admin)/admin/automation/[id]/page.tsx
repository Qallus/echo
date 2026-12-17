import Link from "next/link";
import { notFound } from "next/navigation";
import { Monitor } from "lucide-react";
import { AutomationStudio } from "@/components/automations/studio";
import { Button } from "@/components/ui/button";
import { automationForEditing, automationsAccess, builderChoices } from "@/lib/automations/data";

export const metadata = { title: "Automation · Admin · Redial" };

// The builder for one staff automation (Redial's own CRM).
export default async function AdminAutomationStudioPage({ params }: { params: Promise<{ id: string }> }) {
  await automationsAccess();
  const { id } = await params;
  const automation = /^[0-9a-f-]{36}$/i.test(id) ? await automationForEditing(id) : null;
  if (!automation || automation.workspace.id) notFound();
  const choices = await builderChoices(null, automation.id);
  return (
    <>
      <div className="hidden md:block"><AutomationStudio initial={automation} choices={choices} /></div>
      <div className="mx-auto max-w-md space-y-3 px-4 py-16 text-center md:hidden">
        <Monitor className="mx-auto size-8 text-muted-foreground" />
        <p className="font-semibold">Open the builder on a computer</p>
        <p className="text-sm text-muted-foreground">Building &ldquo;{automation.name}&rdquo; needs a bigger screen. You can still see the automations on your phone.</p>
        <Button variant="outline" nativeButton={false} render={<Link href="/admin/automation" />}>Back to Automation</Button>
      </div>
    </>
  );
}
