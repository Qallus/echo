import { Workflow } from "lucide-react";
import { FlowList } from "@/components/flows/flow-list";
import { requireUser } from "@/lib/data";
import { myFlows } from "@/lib/flows/data";
import { PageTitle } from "@/components/shell/page-title";

export const metadata = { title: "Call Tree · Redial" };

// Call flows the person owns or can edit (manage_flows on a line it runs on).
export default async function FlowsPage() {
  const user = await requireUser();
  const flows = await myFlows(user.id);
  return (
    <div className="w-full space-y-6 px-4 pt-4 pb-8 sm:px-6 lg:px-8 2xl:px-10">
      <PageTitle title="Call Tree" icon={<Workflow />}>
        <p>Build what callers hear and where their calls go: greetings, phone menus, business hours, extensions, your AI assistant and voicemail.</p>
      </PageTitle>
      <FlowList flows={flows} />
    </div>
  );
}
