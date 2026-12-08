import Link from "next/link";
import { redirect } from "next/navigation";
import { AudioWaveform, Phone, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CallsView } from "@/components/redial/calls-view";
import { AddMinutesButton } from "@/components/redial/usage-button";
import { can, getStaff } from "@/lib/admin/guard";
import { getMyProfile, requireUser } from "@/lib/data";
import { lineDetail, lineProtectionData, myLines, staffCallCosts } from "@/lib/redial/data";
import { redialUsage } from "@/lib/redial/usage";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { PageTitle } from "@/components/shell/page-title";

export const metadata = { title: "Calls · Redial" };

// Redial call screening: screened calls and messages, callbacks, rules and
// the assistant, for one of the member's lines.
export default async function CallsPage({ searchParams }: { searchParams: Promise<{ line?: string; call?: string; tab?: string }> }) {
  const user = await requireUser();
  const [{ line: lineId, call, tab }, lines, profile, staff] = await Promise.all([searchParams, myLines(), getMyProfile(), getStaff()]);
  // No line yet: set Redial up first.
  if (!lines.length) redirect("/setup");
  const line = lines.find((l) => l.id === lineId) ?? lines[0];
  const [detail, usage, protection, costs] = await Promise.all([
    lineDetail(line.id, line.access), line.access.owner ? createClient().then((s) => redialUsage(s, user.id)) : Promise.resolve(null),
    line.access.owner ? lineProtectionData(line.id) : Promise.resolve(null),
    staffCallCosts(can(staff, "billing.view")),
  ]);
  const pretty = line.number.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3");

  return (
    <div className="w-full space-y-4 px-4 pt-4 pb-4 sm:px-6 md:pb-6 lg:px-8 2xl:px-10">
      <PageTitle title="Dialpad">
        <p>Calls and messages on {line.label ? `${line.label}, ` : ""}{pretty}: place calls, see screened calls, voicemails and callbacks, and set your rules and assistant.</p>
      </PageTitle>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* One row of buttons that slides sideways when it doesn't fit. */}
        <div className="-mx-4 flex min-w-0 max-w-[calc(100%+2rem)] gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:max-w-full sm:px-0 [&::-webkit-scrollbar]:hidden">
          {line.access.owner && <Button variant="outline" size="sm" className="shrink-0" nativeButton={false} render={<Link href="/calls/phones" />}><Phone /> Phones</Button>}
          <Button variant="outline" size="sm" className="shrink-0" nativeButton={false} render={<Link href="/call-tree" />}><Workflow /> Call Tree</Button>
          <Button variant="outline" size="sm" className="shrink-0" nativeButton={false} render={<Link href="/studio?tab=studio" />}><AudioWaveform /> Greeting Studio</Button>
          {usage && <AddMinutesButton usage={usage} />}
        </div>
        {lines.length > 1 && (
          <nav aria-label="Lines" className="flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1">
            {lines.map((l) => (
              <Link key={l.id} href={`/calls?line=${l.id}`} className={cn("rounded-md px-2.5 py-1 text-xs font-medium", l.id === line.id ? "bg-card shadow-sm" : "text-muted-foreground")}>{l.label}</Link>
            ))}
          </nav>
        )}
      </div>
      <CallsView key={line.id} line={line} access={line.access} {...detail} usage={usage} initialCall={call ?? null} initialTab={tab ?? null} canCrm={can(staff, "crm.manage")} costs={costs} protection={protection}
        ownerFirst={profile.fullName?.trim().split(/\s+/)[0] ?? "you"} />
    </div>
  );
}
