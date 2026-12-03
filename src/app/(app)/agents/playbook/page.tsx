import { AgentTabs } from "@/components/live-agents/agent-tabs";
import { PlaybookEditor } from "@/components/live-agents/playbook-editor";
import { listWorkspaces, requireUser } from "@/lib/data";
import { playbooksFor, transferNumbers } from "@/lib/live-agents/playbook-data";

export const metadata = { title: "Playbook · Live Agents · Redial" };

// For businesses: how their Live Agents handle a call.
export default async function PlaybookPage() {
  await requireUser();
  const mine = (await listWorkspaces()).filter((w) => w.role === "owner" || w.role === "admin");
  const ids = mine.map((w) => w.id);
  const [{ ready, byWorkspace }, numbers] = await Promise.all([playbooksFor(ids), transferNumbers(ids)]);
  return (
    <div className="w-full space-y-5 px-4 py-6 sm:px-6 lg:px-8 2xl:px-10">
      <div className="max-md:sr-only">
        <h1 className="text-2xl font-semibold tracking-tight">Playbook</h1>
        <p className="text-sm text-muted-foreground">Tell your Live Agents what to say, who&apos;s on your team and what you sell.</p>
      </div>
      <AgentTabs />
      {!mine.length ? <p className="text-sm text-muted-foreground">Only a business&apos;s owners and admins can edit its playbook.</p>
        : !ready ? <p className="text-sm text-muted-foreground">The playbook couldn&apos;t load. Please try again soon.</p>
          : <PlaybookEditor workspaces={mine.map((w) => ({ id: w.id, name: w.isPersonal ? "Personal" : w.name }))} playbooks={byWorkspace} numbers={numbers} />}
    </div>
  );
}
